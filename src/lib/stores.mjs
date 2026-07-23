// Storage backends, ported from the legacy app. Two modes ship to a static
// host: Scratchpad (localStorage) and Browser (File System Access API). The
// legacy Server/Dropbox modes are dropped — they need a backend a static host
// cannot provide.
//
// Every backend exposes the same shape so the UI never branches on mode:
//   { listDir, readFile, writeFile, mkdir, deleteFile, deleteFolder, moveFile, moveDir, pathExists?, allFiles?, clear? }

import { joinPath, splitPath, normalizeDir, shouldIgnoreName } from "./paths.mjs";

/* ============================ Scratchpad ============================
 * localStorage-backed virtual vault (per-browser, per-origin). Ported verbatim
 * from the legacy app so existing scratchpades keep working. */
export const scratchpad = (() => {
  const KEY = "scratchpadV1";
  const LEGACY_KEY = "demoVaultV1";
  const SEP = "/";
  const INTRO_PATH = "Scratchpad.md";

  function introMd() {
    return `# Scratchpad

Quick notes saved **in this browser**. Want them on other devices? Open **Sync**
(the ⟳ icon top-right) to sync via a GitHub Gist, or — in the extension — via your
Chrome account.

On a shared machine, move your notes into your real vault:

- **Export notes** downloads every note as a .md file, or
- **Copy to folder...** writes them straight into a vault folder you pick.

These notes live in localStorage; click **Clear data** (footer) to wipe everything
(including sync tokens) before you walk away.`;
  }

  function normalize(rel) {
    return (rel || "")
      .toString()
      .replaceAll("\\", "/")
      .replaceAll(/^\/+/g, "")
      .replaceAll(/\/+$/g, "");
  }
  function split(rel) {
    const s = normalize(rel);
    return s ? s.split(SEP).filter(Boolean) : [];
  }
  function parentDir(rel) {
    const parts = split(rel);
    parts.pop();
    return parts.join(SEP);
  }
  function basename(rel) {
    const parts = split(rel);
    return parts.length ? parts[parts.length - 1] : "";
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      if (!parsed.files || typeof parsed.files !== "object") return null;
      if (!parsed.dirs || typeof parsed.dirs !== "object") return null;
      return parsed;
    } catch {
      return null;
    }
  }
  function save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      // Notify the sync layer that the Scratchpad changed (it schedules a debounced
      // sync). The provider ignores this while applying remote changes itself.
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("note:scratch-change"));
    } catch {}
  }
  function ensureSeed() {
    const existing = load();
    if (existing) {
      if (!existing.dirs || typeof existing.dirs !== "object") existing.dirs = { "": true };
      if (!existing.dirs[""]) existing.dirs[""] = true;
      return existing;
    }
    // First run on this key: migrate any legacy demo vault, else seed the intro note.
    let migrated = null;
    try {
      const raw = localStorage.getItem(LEGACY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.files && parsed.dirs) migrated = parsed;
      }
    } catch {}
    if (migrated) {
      try {
        localStorage.removeItem(LEGACY_KEY);
      } catch {}
      if (!migrated.dirs || typeof migrated.dirs !== "object") migrated.dirs = { "": true };
      if (!migrated.dirs[""]) migrated.dirs[""] = true;
      save(migrated);
      return migrated;
    }
    const seeded = { files: { [INTRO_PATH]: introMd() }, dirs: { "": true } };
    save(seeded);
    return seeded;
  }

  function mkdir(dirRel) {
    const data = ensureSeed();
    const p = normalize(dirRel);
    if (!p) return;
    const parts = split(p);
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      data.dirs[cur] = true;
    }
    save(data);
  }
  // Ensure ancestor dirs exist ON a given data object (no re-seed / save), so the
  // caller's single save() isn't clobbered by mkdir's separate ensureSeed+save.
  function ensureAncestors(data, dirRel) {
    const parts = split(normalize(dirRel));
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      data.dirs[cur] = true;
    }
  }
  function listDir(dirRel) {
    const data = ensureSeed();
    const d = normalize(dirRel);
    const entries = [];
    for (const p of Object.keys(data.dirs || {})) {
      if (!p) continue;
      if (parentDir(p) !== d) continue;
      const name = basename(p);
      if (shouldIgnoreName(name)) continue;
      entries.push({ name, path: p, type: "dir" });
    }
    for (const p of Object.keys(data.files || {})) {
      if (parentDir(p) !== d) continue;
      const name = basename(p);
      if (shouldIgnoreName(name)) continue;
      entries.push({ name, path: p, type: "file" });
    }
    entries.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));
    return entries;
  }
  function readFile(fileRel) {
    const data = ensureSeed();
    const p = normalize(fileRel);
    if (!p) throw new Error("Invalid file path");
    const content = data.files[p];
    if (typeof content !== "string") throw new Error("File not found");
    return content;
  }
  function writeFile(fileRel, content) {
    const data = ensureSeed();
    const p = normalize(fileRel);
    if (!p) throw new Error("Invalid file path");
    ensureAncestors(data, parentDir(p));
    data.files[p] = (content ?? "").toString();
    save(data);
  }
  function deleteFile(fileRel) {
    const data = ensureSeed();
    const p = normalize(fileRel);
    if (!p) throw new Error("Invalid file path");
    if (!(p in data.files)) throw new Error("File not found");
    delete data.files[p];
    save(data);
  }
  function moveFile(fromRel, toRel) {
    const data = ensureSeed();
    const from = normalize(fromRel);
    const to = normalize(toRel);
    if (!from || !to) throw new Error("Invalid path");
    if (!(from in data.files)) throw new Error("File not found");
    if (to in data.files) throw new Error("Destination already exists");
    ensureAncestors(data, parentDir(to));
    data.files[to] = data.files[from];
    delete data.files[from];
    save(data);
  }
  function exists(relPath) {
    const data = ensureSeed();
    const p = normalize(relPath);
    if (!p) return true;
    return p in data.files || p in (data.dirs || {});
  }
  function allFiles() {
    const data = ensureSeed();
    return Object.keys(data.files || {})
      .filter((p) => typeof data.files[p] === "string")
      .map((p) => ({ path: p, content: data.files[p] }));
  }
  function deleteFolder(dirRel) {
    const data = ensureSeed();
    const d = normalize(dirRel);
    if (!d) throw new Error("Cannot delete the vault root");
    if (!(d in (data.dirs || {}))) throw new Error("Folder not found");
    const prefix = d + "/";
    // purge contained files, the folder, and all descendant folders
    for (const p of Object.keys(data.files || {})) if (p.startsWith(prefix)) delete data.files[p];
    for (const p of Object.keys(data.dirs || {})) if (p === d || p.startsWith(prefix)) delete data.dirs[p];
    save(data);
  }
  function moveDir(fromDirRel, toDirRel) {
    const data = ensureSeed();
    const from = normalize(fromDirRel);
    const to = normalize(toDirRel);
    if (!from || !to) throw new Error("Invalid path");
    if (!(from in (data.dirs || {}))) throw new Error("Folder not found");
    if (to === from || to.startsWith(from + "/")) throw new Error("Cannot move a folder into itself");
    if (to in (data.dirs || {}) || to in (data.files || {})) throw new Error("Destination already exists");
    ensureAncestors(data, parentDir(to)); // ensure ancestors of the destination exist
    const fromPrefix = from + "/";
    // re-key the folder + every descendant folder
    for (const p of Object.keys(data.dirs || {})) {
      if (p === from || p.startsWith(fromPrefix)) {
        const rest = p === from ? "" : p.slice(fromPrefix.length);
        const np = rest ? `${to}/${rest}` : to;
        data.dirs[np] = true;
        delete data.dirs[p];
      }
    }
    // re-key every contained file
    for (const p of Object.keys(data.files || {})) {
      if (p.startsWith(fromPrefix)) {
        const np = `${to}/${p.slice(fromPrefix.length)}`;
        data.files[np] = data.files[p];
        delete data.files[p];
      }
    }
    save(data);
  }
  function clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {}
  }

  return { listDir, readFile, writeFile, mkdir, deleteFile, deleteFolder, moveFile, moveDir, clear, allFiles, exists };
})();

/* ===================== IndexedDB handle store =====================
 * Persists the File System Access root handle so a Browser vault reopens on
 * reload (permission must be re-granted interactively). Verbatim port. */
export const handleStore = (() => {
  const DB_NAME = "obsidian-web";
  const STORE = "vault";
  const KEY = "rootHandle";

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function get() {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const store = tx.objectStore(STORE);
        const req = store.get(KEY);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }
  async function set(handle) {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        const req = store.put(handle, KEY);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }
  async function clear() {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        const req = store.delete(KEY);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  return { get, set, clear };
})();

/* ===================== Browser (File System Access) ===================== */
async function getDirHandleByPath(rootHandle, dirRel, { create } = {}) {
  if (!rootHandle) throw new Error("No local vault selected");
  let current = rootHandle;
  for (const part of splitPath(dirRel)) {
    current = await current.getDirectoryHandle(part, { create: Boolean(create) });
  }
  return current;
}
async function getFileHandleByPath(rootHandle, fileRel, { create } = {}) {
  const parts = splitPath(fileRel);
  const filename = parts.pop();
  if (!filename) throw new Error("Invalid file path");
  const parentDir = parts.length ? parts.join("/") : "";
  const dirHandle = await getDirHandleByPath(rootHandle, parentDir, { create: Boolean(create) });
  return await dirHandle.getFileHandle(filename, { create: Boolean(create) });
}

export const browser = {
  async listDir(rootHandle, dirRel) {
    const dirHandle = await getDirHandleByPath(rootHandle, dirRel, { create: false });
    const entries = [];
    for await (const [name, handle] of dirHandle.entries()) {
      if (shouldIgnoreName(name)) continue;
      const relPath = joinPath(normalizeDir(dirRel), name);
      if (handle.kind === "directory") entries.push({ name, path: relPath, type: "dir" });
      else entries.push({ name, path: relPath, type: "file" });
    }
    entries.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));
    return entries;
  },
  async readFile(rootHandle, fileRel) {
    const handle = await getFileHandleByPath(rootHandle, fileRel, { create: false });
    const file = await handle.getFile();
    return await file.text();
  },
  async readBlob(rootHandle, fileRel) {
    const handle = await getFileHandleByPath(rootHandle, fileRel, { create: false });
    return await handle.getFile();
  },
  async writeBlob(rootHandle, fileRel, blob) {
    const handle = await getFileHandleByPath(rootHandle, fileRel, { create: true });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
  },
  async writeFile(rootHandle, fileRel, content) {
    const handle = await getFileHandleByPath(rootHandle, fileRel, { create: true });
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
  },
  async mkdir(rootHandle, dirRel) {
    await getDirHandleByPath(rootHandle, dirRel, { create: true });
  },
  async deleteFile(rootHandle, fileRel) {
    const parts = splitPath(fileRel);
    const name = parts.pop();
    if (!name) throw new Error("Invalid file path");
    const parent = parts.length ? parts.join("/") : "";
    const dir = await getDirHandleByPath(rootHandle, parent, { create: false });
    await dir.removeEntry(name);
  },
  async deleteFolder(rootHandle, dirRel) {
    const parts = splitPath(dirRel);
    const name = parts.pop();
    if (!name) throw new Error("Cannot delete the vault root");
    const parent = parts.length ? parts.join("/") : "";
    const dir = await getDirHandleByPath(rootHandle, parent, { create: false });
    await dir.removeEntry(name, { recursive: true });
  },
  // FS Access has no atomic directory move → recursive copy then delete.
  async moveDir(rootHandle, fromDirRel, toDirRel) {
    if (await this.pathExists(rootHandle, toDirRel)) throw new Error("Destination already exists");
    const fromParts = splitPath(fromDirRel);
    const fromName = fromParts.pop();
    if (!fromName) throw new Error("Cannot move the vault root");
    const fromParent = fromParts.length ? fromParts.join("/") : "";
    const fromParentHandle = await getDirHandleByPath(rootHandle, fromParent, { create: false });
    const fromHandle = await fromParentHandle.getDirectoryHandle(fromName, { create: false });
    const toParts = splitPath(toDirRel);
    const toName = toParts.pop();
    const toParent = toParts.length ? toParts.join("/") : "";
    const toParentHandle = await getDirHandleByPath(rootHandle, toParent, { create: true });
    const copyTree = async (srcHandle, destParentHandle, name) => {
      const destHandle = await destParentHandle.getDirectoryHandle(name, { create: true });
      for await (const [childName, childHandle] of srcHandle.entries()) {
        if (shouldIgnoreName(childName)) continue;
        if (childHandle.kind === "directory") {
          await copyTree(childHandle, destHandle, childName);
        } else {
          const file = await childHandle.getFile();
          const out = await destHandle.getFileHandle(childName, { create: true });
          const w = await out.createWritable();
          await w.write(file);
          await w.close();
        }
      }
    };
    await copyTree(fromHandle, toParentHandle, toName);
    await fromParentHandle.removeEntry(fromName, { recursive: true });
  },
  async pathExists(rootHandle, relPath) {
    try {
      const parts = splitPath(relPath);
      if (parts.length === 0) return true;
      const name = parts.pop();
      const parent = parts.length ? parts.join("/") : "";
      const dir = await getDirHandleByPath(rootHandle, parent, { create: false });
      try {
        await dir.getDirectoryHandle(name, { create: false });
        return true;
      } catch {}
      try {
        await dir.getFileHandle(name, { create: false });
        return true;
      } catch {}
      return false;
    } catch {
      return false;
    }
  },
  // FS Access has no atomic move on all targets → copy then delete.
  async moveFile(rootHandle, fromRel, toRel) {
    if (await this.pathExists(rootHandle, toRel)) throw new Error("Destination already exists");
    const content = await this.readFile(rootHandle, fromRel);
    await this.writeFile(rootHandle, toRel, content);
    await this.deleteFile(rootHandle, fromRel);
  },
};

/* ===================== Unified backend facade =====================
 * Binds the current mode + root handle to a uniform interface. */
export function createBackend(mode, rootHandle) {
  if (mode === "scratch") {
    return {
      kind: "scratch",
      listDir: (d) => Promise.resolve(scratchpad.listDir(d)),
      readFile: (f) => Promise.resolve(scratchpad.readFile(f)),
      writeFile: (f, c) => Promise.resolve(scratchpad.writeFile(f, c)),
      readBlob: () => Promise.resolve(null),
      writeBlob: () => Promise.reject(new Error("The Scratchpad cannot store images.")),
      mkdir: (d) => Promise.resolve(scratchpad.mkdir(d)),
      deleteFile: (f) => Promise.resolve(scratchpad.deleteFile(f)),
      deleteFolder: (d) => Promise.resolve(scratchpad.deleteFolder(d)),
      moveFile: (f, t) => Promise.resolve(scratchpad.moveFile(f, t)),
      moveDir: (f, t) => Promise.resolve(scratchpad.moveDir(f, t)),
      pathExists: (f) => Promise.resolve(scratchpad.exists(f)),
      allFiles: () => Promise.resolve(scratchpad.allFiles()),
      clear: () => scratchpad.clear(),
    };
  }
  if (mode === "browser") {
    return {
      kind: "browser",
      listDir: (d) => browser.listDir(rootHandle, d),
      readFile: (f) => browser.readFile(rootHandle, f),
      writeFile: (f, c) => browser.writeFile(rootHandle, f, c),
      readBlob: (f) => browser.readBlob(rootHandle, f),
      writeBlob: (f, b) => browser.writeBlob(rootHandle, f, b),
      mkdir: (d) => browser.mkdir(rootHandle, d),
      deleteFile: (f) => browser.deleteFile(rootHandle, f),
      deleteFolder: (d) => browser.deleteFolder(rootHandle, d),
      moveFile: (f, t) => browser.moveFile(rootHandle, f, t),
      moveDir: (f, t) => browser.moveDir(rootHandle, f, t),
      pathExists: (f) => browser.pathExists(rootHandle, f),
    };
  }
  throw new Error(`Unknown backend mode: ${mode}`);
}
