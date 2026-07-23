import { test } from "node:test";
import assert from "node:assert/strict";

// Regression guard for the chrome.storage.sync transport. The chrome wrapper had
// no coverage, which let a `resolve()` (no-arg) bug in pget ship: pull resolved to
// undefined and `all[META]` threw "Cannot read properties of undefined". This mocks
// chrome.storage.sync over an in-memory Map and round-trips a payload end-to-end.

// Fake chrome MUST exist before importing sync.mjs — its module-init `available`
// check reads `chrome?.storage?.sync` once, at import time.
function makeChromeApi() {
  const store = new Map();
  return {
    storage: {
      sync: {
        get(keys, cb) {
          const out = {};
          if (keys === null || keys === undefined) for (const [k, v] of store) out[k] = v;
          else for (const k of [].concat(keys)) if (store.has(k)) out[k] = store.get(k);
          queueMicrotask(() => cb(out));
        },
        set(obj, cb) {
          for (const [k, v] of Object.entries(obj)) store.set(k, v);
          queueMicrotask(() => cb());
        },
        remove(keys, cb) {
          for (const k of [].concat(keys)) store.delete(k);
          queueMicrotask(() => cb());
        },
      },
    },
  };
}

globalThis.chrome = makeChromeApi();
const { transports } = await import("../src/lib/sync.mjs");

test("chrome push→pull round-trips CJK + emoji (byte chunking + pget result)", async () => {
  const payload = {
    v: 1,
    notes: { "한글/노트.md": { c: "내용입니다 🚀✨ — emoji + CJK", m: 123456789 } },
    deleted: { "삭제됨.md": 1000 },
  };
  await transports.chrome.push({}, payload);
  const back = await transports.chrome.pull();
  assert.deepEqual(back, payload);
});

test("chrome multi-chunk payload reassembles exactly (>5000 bytes)", async () => {
  // CHROME_CHUNK_BYTES is 5000; build a payload whose JSON clearly spans >1 chunk.
  const big = "다".repeat(4000); // each 다 is 3 UTF-8 bytes → 12KB of content alone
  const payload = { v: 1, notes: { "Big.md": { c: big, m: 2 } }, deleted: {} };
  await transports.chrome.push({}, payload);
  const back = await transports.chrome.pull();
  assert.equal(back.notes["Big.md"].c, big);
  assert.equal(back.notes["Big.md"].c.length, 4000);
});

test("chrome pull returns null when nothing is stored", async () => {
  // Swap in a fresh empty fake (pull/push read `chrome` at call time) → no META → null.
  globalThis.chrome = makeChromeApi();
  const back = await transports.chrome.pull();
  assert.equal(back, null);
});
