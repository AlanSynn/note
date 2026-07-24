// Cross-device sync for the Scratchpad. Two no-backend transports:
//
//   1. GitHub Gist  — works on web + extension. Auth = a user-provided
//      Personal Access Token that carries Gists access (classic `gist` scope, or
//      fine-grained Gists account permission). The token is the user's own,
//      stored only in this browser's localStorage; never logged/committed.
//   2. chrome.storage.sync — extension only. Syncs through the user's Chrome
//      account (zero config, no token); ~100KB quota, chunked to fit 8KB/item.
//
// Conflict policy: per-note LAST-WRITE-WINS by mtime (ms). Deletions propagate
// via tombstones (pruned after 30 days). Text notes only — Browser mode (local
// folder) is intentionally NOT synced; it already lives on disk.
//
// The payload stored in both transports is identical JSON:
//   { v: 1, notes: { [path]: { c: content, m: mtimeMs } }, deleted: { [path]: mtimeMs } }
//
// This module is storage/transport only — it has no React. The vault provider
// drives it: pull on open/online/onChanged, debounced push after a scratch write.

import { scratchpad } from "./stores.mjs";
import { planReconcile, buildPayload } from "./sync-merge.mjs";

const SETTINGS_KEY = "syncSettingsV1"; // { gistToken?, gistId?, chromeOn?, lastSyncedAt? }
const STATE_KEY = "syncStateV1"; // { base?, mtimes?, tombstones? }

const GIST_FILE = "note-scratchpad.json";
const GIST_API = "https://api.github.com/gists";
const gistHeaders = (token) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "Content-Type": "application/json",
});

// ----------------------------- local state -----------------------------

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

export function getSettings() {
  return readJson(SETTINGS_KEY, {});
}
export function saveSettings(s) {
  writeJson(SETTINGS_KEY, s);
}
function getState() {
  return readJson(STATE_KEY, { base: {}, mtimes: {}, tombstones: {} });
}
function saveState(s) {
  writeJson(STATE_KEY, s);
}

// ----------------------------- snapshot --------------------------------

function localSnapshot() {
  // { [path]: content } of the current Scratchpad.
  const out = {};
  for (const f of scratchpad.allFiles()) out[f.path] = f.content;
  return out;
}

// ----------------------------- Gist transport --------------------------

async function gistPull(token, gistId) {
  if (!gistId) return null;
  const res = await fetch(`${GIST_API}/${gistId}`, { headers: gistHeaders(token) });
  if (res.status === 404) return null; // deleted remotely → treat as empty
  if (res.status === 401 || res.status === 403) throw new SyncAuthError("GitHub rejected the token");
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  const data = await res.json();
  const raw = data?.files?.[GIST_FILE]?.content;
  if (!raw) return null;
  return JSON.parse(raw);
}

async function gistPush(token, gistId, payload) {
  const body = JSON.stringify({
    description: "note — scratchpad sync (do not edit by hand)",
    public: false,
    files: { [GIST_FILE]: { content: JSON.stringify(payload) } },
  });
  if (gistId) {
    const res = await fetch(`${GIST_API}/${gistId}`, {
      method: "PATCH",
      headers: gistHeaders(token),
      body,
    });
    if (res.status === 401 || res.status === 403) throw new SyncAuthError("GitHub rejected the token");
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    return gistId;
  }
  const res = await fetch(GIST_API, { method: "POST", headers: gistHeaders(token), body });
  if (res.status === 401 || res.status === 403) throw new SyncAuthError("GitHub rejected the token");
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  const data = await res.json();
  if (!data?.id) throw new Error("GitHub returned no gist id");
  return data.id;
}

// Light validation: does this token authenticate against the Gist API?
// Returns { ok, status } so the caller can show a useful message (403 ⇒ token
// lacks Gists access — classic missing gist scope, or fine-grained missing the
// Gists account permission; 401 ⇒ bad/expired token).
export async function gistTokenLooksValid(token) {
  const res = await fetch(`${GIST_API}?per_page=1`, { headers: gistHeaders(token) });
  return { ok: res.ok, status: res.status };
}

class SyncAuthError extends Error {
  constructor(msg) {
    super(msg);
    this.name = "SyncAuthError";
  }
}

// ----------------------------- chrome.storage.sync ---------------------

// Self-write window. When WE push to chrome.storage.sync, onChanged fires for
// our own write a moment later. The provider ignores onChanged within this
// window so it can't echo back into another sync pass (belt-and-suspenders
// alongside the no-op skip in syncNow, which is the primary loop-breaker).
let lastChromePushAt = 0;
export function isLikelySelfChange() {
  return Date.now() - lastChromePushAt < 5000;
}

const chromeSync = (() => {
  const available = typeof chrome !== "undefined" && !!chrome?.storage?.sync;
  const PREFIX = "noteSync_c";
  const META = "noteSync_meta";
  // chrome.storage.sync caps each ITEM at QUOTA_BYTES_PER_ITEM (8192) measured in
  // UTF-8 bytes (key + value). We chunk the payload at raw-byte boundaries and
  // base64 each chunk so the stored value is ASCII (1 byte/char) and round-trips
  // exactly — no UTF-16 code-unit slicing, no mid-codepoint splits. 5000 raw bytes
  // → ~6666 base64 chars, comfortably under 8192 even with the key.
  const CHUNK_BYTES = 5000;
  const QUOTA_BYTES = 102400; // chrome.storage.sync total quota

  function lastErr() {
    return typeof chrome !== "undefined" && chrome.runtime ? chrome.runtime.lastError : null;
  }
  // Promisify and SURFACE chrome.runtime.lastError. The old wrappers resolved
  // unconditionally, so a quota overflow silently "succeeded" and the dialog
  // showed ok while nothing was written. Now it rejects and the user sees error.
  function pget(keys) {
    return new Promise((resolve, reject) =>
      chrome.storage.sync.get(keys, (result) => {
        const e = lastErr();
        if (e) reject(new Error(e.message));
        else resolve(result);
      })
    );
  }
  function pset(obj) {
    return new Promise((resolve, reject) =>
      chrome.storage.sync.set(obj, () => {
        const e = lastErr();
        if (e) reject(new Error(e.message));
        else resolve();
      })
    );
  }
  function pdel(keys) {
    return new Promise((resolve, reject) =>
      chrome.storage.sync.remove(keys, () => {
        const e = lastErr();
        if (e) reject(new Error(e.message));
        else resolve();
      })
    );
  }

  function bytesToB64(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  return {
    available,
    async pull() {
      if (!available) return null;
      const all = await pget(null);
      const meta = all[META];
      if (!meta || !meta.n) return null;
      const parts = [];
      for (let i = 0; i < meta.n; i++) {
        const chunk = all[`${PREFIX}${i}`];
        if (typeof chunk !== "string") return null; // torn/missing chunk → treat as empty, retry next cycle
        parts.push(b64ToBytes(chunk));
      }
      if (!parts.length) return null;
      const total = parts.reduce((n, p) => n + p.length, 0);
      const merged = new Uint8Array(total);
      let off = 0;
      for (const p of parts) {
        merged.set(p, off);
        off += p.length;
      }
      return JSON.parse(new TextDecoder().decode(merged));
    },
    async push(payload) {
      if (!available) return;
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      const chunks = [];
      for (let i = 0; i < bytes.length; i += CHUNK_BYTES) {
        chunks.push(bytesToB64(bytes.subarray(i, i + CHUNK_BYTES)));
      }
      // Pre-check the total stored footprint against the quota so an oversized
      // scratchpad fails loudly here instead of as a per-item lastError mid-write.
      const storedBytes =
        META.length + 8 + chunks.reduce((n, c) => n + PREFIX.length + 8 + c.length, 0);
      if (storedBytes > QUOTA_BYTES - 4000) {
        throw new Error(
          "Scratchpad too large for Chrome account sync (~100KB). Use Gist sync or export notes."
        );
      }
      // No timestamp in META: identical content ⇒ identical items ⇒ chrome.storage
      // does not fire onChanged, so a no-op push can't echo back into a sync pass.
      const obj = { [META]: { n: chunks.length } };
      chunks.forEach((c, i) => (obj[`${PREFIX}${i}`] = c));
      // Remove stale higher-index chunks left by a previous (larger) push.
      const all = await pget(null);
      const stale = Object.keys(all)
        .filter((k) => k.startsWith(PREFIX) && +k.slice(PREFIX.length) >= chunks.length);
      if (stale.length) await pdel(stale);
      lastChromePushAt = Date.now();
      await pset(obj);
    },
    async clear() {
      if (!available) return;
      const all = await pget(null).catch(() => ({}));
      const keys = Object.keys(all).filter((k) => k === META || k.startsWith(PREFIX));
      if (keys.length) await pdel(keys).catch(() => {});
    },
  };
})();

// Conf-machine hygiene: wipe the noteSync_* items from chrome.storage.sync so
// clear-data also clears the synced copy on this profile's Chrome account store.
export function clearChromeSync() {
  return chromeSync.clear();
}

// ----------------------------- orchestrator ----------------------------

// Canonical string of a payload (key order independent) for cheap equality.
function stableSig(payload) {
  if (!payload) return "";
  const sortDeep = (v) => {
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map(sortDeep);
    return Object.keys(v)
      .sort()
      .reduce((acc, k) => {
        acc[k] = sortDeep(v[k]);
        return acc;
      }, {});
  };
  return JSON.stringify(sortDeep(payload));
}

// Run one sync pass for the given transport. `transport` = { pull, push }.
// Throws SyncAuthError on a bad token. `applyWrites(writes, deletes)` applies
// remote-won changes to the Scratchpad (caller guards the change event).
export async function syncNow({ transport, applyWrites }) {
  const settings = getSettings();
  const state = getState();
  const now = Date.now();

  const remote = await transport.pull(settings).catch((e) => {
    if (e instanceof SyncAuthError) throw e;
    throw new Error(`pull failed: ${e.message}`);
  });

  const local = localSnapshot();
  const { writes, deletes, mtimes, tombstones } = planReconcile(local, state, remote, now);

  // Apply remote-won changes to the Scratchpad (caller guards the change event).
  if (writes.length || deletes.length) await applyWrites(writes, deletes);

  const after = localSnapshot();
  const payload = buildPayload(after, mtimes, tombstones, now);

  // NO-OP SKIP — the primary self-trigger loop-breaker. If nothing diverges from
  // what's already remote, skip the push entirely. Our own push then never
  // re-fires an onChanged echo, so the chrome.storage loop can't sustain itself;
  // it also avoids pointless Gist PATCH calls.
  const changed = stableSig(remote) !== stableSig(payload);
  if (changed) await transport.push(settings, payload);

  saveState({ base: after, mtimes, tombstones });
  settings.lastSyncedAt = now;
  saveSettings(settings);
  return { changed };
}

// Build transports bound to credentials (read fresh from settings each call so a
// token change mid-session is honored). `gist` requires settings.gistToken.
export const transports = {
  gist: {
    async pull(settings) {
      return settings.gistToken ? gistPull(settings.gistToken, settings.gistId) : null;
    },
    async push(settings, payload) {
      if (!settings.gistToken) return;
      const id = await gistPush(settings.gistToken, settings.gistId, payload);
      if (id && id !== settings.gistId) {
        settings.gistId = id; // first push created the gist — persist its id
        saveSettings(settings);
      }
    },
  },
  chrome: {
    async pull() {
      return chromeSync.pull();
    },
    async push(_settings, payload) {
      return chromeSync.push(payload);
    },
  },
};

export const isChromeSyncAvailable = chromeSync.available;

// Returns true if any transport is currently enabled (so the provider knows
// whether to schedule syncs / show the sync affordance).
export function anySyncEnabled() {
  const s = getSettings();
  return Boolean(s.gistToken) || (isChromeSyncAvailable && Boolean(s.chromeOn));
}
