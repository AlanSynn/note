import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createBackend, handleStore, scratchpad } from "./lib/stores.mjs";
import { basenameOf, parentDirOf, normalizeDir, joinPath, stripMdExtension } from "./lib/paths.mjs";
import { IS_EXTENSION, HOSTED_APP_URL } from "./lib/env.mjs";

const AUTOSAVE_DELAY_MS = 1200;

const VaultContext = createContext(null);
export const useVault = () => {
  const ctx = useContext(VaultContext);
  if (!ctx) throw new Error("useVault must be used inside <VaultProvider>");
  return ctx;
};

async function verifyPermission(handle) {
  const opts = { mode: "readwrite" };
  try {
    if ((await handle.queryPermission(opts)) === "granted") return true;
    if ((await handle.requestPermission(opts)) === "granted") return true;
  } catch {}
  return false;
}

export function VaultProvider({ children }) {
  const [mode, setMode] = useState(null); // 'scratch' | 'browser' | null
  const [rootHandle, setRootHandle] = useState(null);
  const [vaultLabel, setVaultLabel] = useState("");
  const [childrenByDir, setChildrenByDir] = useState({}); // dir -> entries[]
  const [expanded, setExpanded] = useState(() => new Set([""]));
  const [activePath, setActivePath] = useState(null);
  const [activeContent, setActiveContent] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [filter, setFilter] = useState("");
  const [selectedDir, setSelectedDir] = useState("");
  const [view, setView] = useState("split"); // 'edit' | 'split' | 'read'
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") || "light");
  const [status, setStatus] = useState("Ready.");
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Lightweight modal prompt/confirm primitives (no native prompt/confirm).
  const [prompt, setPrompt] = useState(null); // {title,label,defaultValue,help,okLabel,resolve}
  const [confirm, setConfirm] = useState(null); // {title,body,okLabel,danger,resolve}

  const backend = useMemo(() => (mode ? createBackend(mode, rootHandle) : null), [mode, rootHandle]);

  const contentRef = useRef("");
  const autosaveTimer = useRef(null);
  const blobCache = useRef(new Map());

  const dirty = activeContent !== savedContent;

  // ---- theme side-effects ----
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  // ---- restore a previously-picked Browser vault on load ----
  useEffect(() => {
    if (IS_EXTENSION) {
      // New-tab extension: land straight on the Scratchpad. There is no Browser
      // handle to restore, and the FS-Access directory picker is unreliable from
      // chrome-extension:// pages, so don't attempt local-vault restore here.
      openScratchpad();
      return;
    }
    (async () => {
      try {
        const handle = await handleStore.get();
        if (handle && (await verifyPermission(handle))) {
          await openBrowser(handle, { skipPicker: true });
          return;
        }
      } catch {}
      setMode(null);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- prompt/confirm helpers ----
  const runPrompt = useCallback((opts) => new Promise((resolve) => setPrompt({ ...opts, resolve })), []);
  const runConfirm = useCallback((opts) => new Promise((resolve) => setConfirm({ ...opts, resolve })), []);

  // ---- status ----
  const flash = useCallback((msg) => setStatus(msg), []);

  // ---- tree loading ----
  const loadDir = useCallback(
    async (dir) => {
      if (!backend) return;
      const d = normalizeDir(dir);
      try {
        const entries = await backend.listDir(d);
        setChildrenByDir((prev) => ({ ...prev, [d]: entries }));
      } catch (e) {
        flash(`Could not list ${d || "vault"}: ${e.message}`);
      }
    },
    [backend, flash]
  );

  const reloadTree = useCallback(async () => {
    setChildrenByDir({});
    for (const d of expandedRef.current) await loadDir(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadDir]);

  const expandedRef = useRef(expanded);
  useEffect(() => {
    expandedRef.current = expanded;
  }, [expanded]);

  // Load root whenever a vault opens.
  useEffect(() => {
    if (backend) loadDir("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend]);

  const toggleDir = useCallback(
    async (dir) => {
      const d = normalizeDir(dir);
      setExpanded((prev) => {
        const next = new Set(prev);
        if (next.has(d)) next.delete(d);
        else next.add(d);
        return next;
      });
      if (!childrenByDir[d]) await loadDir(d);
    },
    [childrenByDir, loadDir]
  );

  // ---- saving ----
  const save = useCallback(
    async (pathArg) => {
      const path = pathArg || activePath;
      const content = contentRef.current;
      if (!backend || !path) return;
      try {
        await backend.writeFile(path, content);
        setSavedContent(content);
        flash("Saved.");
      } catch (e) {
        flash(`Save failed: ${e.message}`);
      }
    },
    [activePath, backend, flash]
  );

  const scheduleAutosave = useCallback(() => {
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => {
      if (contentRef.current !== savedContentRef.current) save();
    }, AUTOSAVE_DELAY_MS);
  }, [save]);

  const savedContentRef = useRef(savedContent);
  useEffect(() => {
    savedContentRef.current = savedContent;
  }, [savedContent]);

  // ---- content editing ----
  const setContent = useCallback(
    (next) => {
      setActiveContent(next);
      contentRef.current = next;
      scheduleAutosave();
    },
    [scheduleAutosave]
  );

  // ---- open / close vault ----
  const openScratchpad = useCallback(() => {
    setMode("scratch");
    setRootHandle(null);
    setVaultLabel("Scratchpad");
    setActivePath(null);
    setActiveContent("");
    setSavedContent("");
    setSelectedDir("");
    setExpanded(new Set([""]));
    setStatus("Scratchpad ready.");
    // open the intro note if present
    setTimeout(async () => {
      try {
        const entries = scratchpad.listDir("");
        const first = entries.find((e) => e.type === "file");
        if (first) await openFile(first.path, "scratch");
      } catch {}
    }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openBrowser = useCallback(
    async (handle, { skipPicker } = {}) => {
      if (!skipPicker && !handle) {
        if (IS_EXTENSION) {
          // The folder picker is unreliable from chrome-extension:// pages (it
          // can hang). Hand local-vault editing off to the hosted web app.
          flash("Local vault editing runs in the web app — opening it in a new tab.");
          window.open(HOSTED_APP_URL, "_blank", "noopener");
          return;
        }
        try {
          handle = await window.showDirectoryPicker({ id: "browsidian-vault", mode: "readwrite" });
        } catch {
          return;
        }
      }
      if (!handle) return;
      if (!(await verifyPermission(handle))) {
        flash("Permission denied for that folder.");
        return;
      }
      await handleStore.set(handle).catch(() => {});
      setRootHandle(handle);
      setMode("browser");
      setVaultLabel(handle.name);
      setActivePath(null);
      setActiveContent("");
      setSavedContent("");
      setSelectedDir("");
      setExpanded(new Set([""]));
      setStatus(`Opened ${handle.name}.`);
    },
    [flash]
  );

  const closeVault = useCallback(async () => {
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    await handleStore.clear().catch(() => {});
    setMode(null);
    setRootHandle(null);
    setVaultLabel("");
    setActivePath(null);
    setActiveContent("");
    setSavedContent("");
    setChildrenByDir({});
  }, []);

  // ---- file ops ----
  const openFile = useCallback(
    async (path, modeArg) => {
      const be = modeArg === "scratch" ? createBackend("scratch", null) : backend;
      if (!be) return;
      try {
        const content = await be.readFile(path);
        setActivePath(path);
        setActiveContent(content);
        setSavedContent(content);
        contentRef.current = content;
        if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
        flash(`Opened ${basenameOf(path)}.`);
      } catch (e) {
        flash(`Could not open ${path}: ${e.message}`);
      }
    },
    [backend, flash]
  );

  const defaultParent = useCallback(() => {
    if (selectedDir) return selectedDir;
    if (activePath) return parentDirOf(activePath);
    return "";
  }, [selectedDir, activePath]);

  const newFile = useCallback(async () => {
    if (!backend) return;
    const base = defaultParent();
    const name = await runPrompt({
      title: "New file",
      label: "File name",
      defaultValue: `${base ? base + "/" : ""}Untitled.md`,
      help: "Must end in .md",
      okLabel: "Create",
    });
    if (name === null) return;
    const path = name.replaceAll("\\", "/").replace(/^\/+/, "");
    if (!path.toLowerCase().endsWith(".md")) {
      flash("New files must be Markdown (.md).");
      return;
    }
    try {
      await backend.writeFile(path, "");
      await reloadTree();
      // ensure parent expanded
      const parent = parentDirOf(path);
      if (parent) setExpanded((p) => new Set(p).add(normalizeDir(parent)));
      await openFile(path);
    } catch (e) {
      flash(`Could not create file: ${e.message}`);
    }
  }, [backend, defaultParent, runPrompt, reloadTree, openFile, flash]);

  const newFolder = useCallback(async () => {
    if (!backend) return;
    const base = defaultParent();
    const name = await runPrompt({
      title: "New folder",
      label: "Folder path",
      defaultValue: `${base ? base + "/" : ""}Folder`,
      okLabel: "Create",
    });
    if (name === null) return;
    const path = name.replaceAll("\\", "/").replace(/^\/+/, "").replace(/\/+$/, "");
    if (!path) return;
    try {
      await backend.mkdir(path);
      await reloadTree();
      setExpanded((p) => new Set(p).add(normalizeDir(path)));
      setSelectedDir(normalizeDir(path));
    } catch (e) {
      flash(`Could not create folder: ${e.message}`);
    }
  }, [backend, defaultParent, runPrompt, reloadTree, flash]);

  const deleteFile = useCallback(
    async (path) => {
      if (!backend) return;
      const ok = await runConfirm({
        title: "Delete file",
        body: `Delete ${basenameOf(path)}? This cannot be undone.`,
        okLabel: "Delete",
        danger: true,
      });
      if (!ok) return;
      try {
        await backend.deleteFile(path);
        if (activePath === path) {
          setActivePath(null);
          setActiveContent("");
          setSavedContent("");
        }
        await reloadTree();
        flash("Deleted.");
      } catch (e) {
        flash(`Delete failed: ${e.message}`);
      }
    },
    [backend, runConfirm, activePath, reloadTree, flash]
  );

  // ---- move / rename / folder-delete (drag-move + double-click-rename + recursive delete) ----
  const moveEntry = useCallback(
    async (entry, destDir) => {
      if (!backend) return;
      const dest = normalizeDir(destDir);
      const to = joinPath(dest, basenameOf(entry.path));
      if (to === entry.path) {
        flash("Already there.");
        return;
      }
      if (entry.type === "dir" && to.startsWith(entry.path + "/")) {
        flash("Can't move a folder into itself.");
        return;
      }
      const ok = await runConfirm({
        title: `Move ${entry.type}`,
        body: `${entry.path}\n\n→ ${to}`,
        okLabel: "Move",
      });
      if (!ok) return;
      try {
        if (entry.type === "dir") await backend.moveDir(entry.path, to);
        else await backend.moveFile(entry.path, to);
        // retarget the open note if it was the moved entry or lived inside it
        if (activePath && (activePath === entry.path || activePath.startsWith(entry.path + "/"))) {
          setActivePath(to + activePath.slice(entry.path.length));
        }
        if (entry.type === "dir") setExpanded((p) => new Set(p).add(dest));
        await reloadTree();
        flash("Moved.");
      } catch (e) {
        flash(`Move failed: ${e.message}`);
      }
    },
    [backend, runConfirm, activePath, reloadTree, flash]
  );

  const rename = useCallback(
    async (entry) => {
      if (!backend) return;
      const name = await runPrompt({
        title: `Rename ${entry.type}`,
        label: "New name",
        defaultValue: entry.name,
        okLabel: "Rename",
      });
      if (name === null) return;
      const clean = name.trim().replaceAll("\\", "/");
      if (!clean || clean === entry.name) return;
      if (clean.includes("/")) {
        flash("Name must not contain a slash.");
        return;
      }
      if (entry.type === "file" && !clean.toLowerCase().endsWith(".md")) {
        flash("File names must end in .md.");
        return;
      }
      const parent = parentDirOf(entry.path);
      const to = parent ? `${parent}/${clean}` : clean;
      if (to === entry.path) return;
      try {
        if (entry.type === "dir") await backend.moveDir(entry.path, to);
        else await backend.moveFile(entry.path, to);
        if (activePath && (activePath === entry.path || activePath.startsWith(entry.path + "/"))) {
          setActivePath(to + activePath.slice(entry.path.length));
        }
        await reloadTree();
        flash("Renamed.");
      } catch (e) {
        flash(`Rename failed: ${e.message}`);
      }
    },
    [backend, runPrompt, activePath, reloadTree, flash]
  );

  const deleteFolder = useCallback(
    async (dirPath) => {
      if (!backend) return;
      const ok = await runConfirm({
        title: "Delete folder",
        body: `Delete ${basenameOf(dirPath)} and everything inside it? This cannot be undone.`,
        okLabel: "Delete",
        danger: true,
      });
      if (!ok) return;
      try {
        await backend.deleteFolder(dirPath);
        const prefix = normalizeDir(dirPath);
        if (activePath && (activePath === dirPath || activePath.startsWith(prefix + "/"))) {
          setActivePath(null);
          setActiveContent("");
          setSavedContent("");
        }
        // collapse the deleted folder + any expanded descendants; clear selection if inside it
        setExpanded((prev) => {
          const next = new Set();
          for (const d of prev) if (d !== prefix && !d.startsWith(prefix + "/")) next.add(d);
          return next;
        });
        if (selectedDir === prefix || selectedDir.startsWith(prefix + "/")) setSelectedDir("");
        await reloadTree();
        flash("Deleted.");
      } catch (e) {
        flash(`Delete failed: ${e.message}`);
      }
    },
    [backend, runConfirm, activePath, selectedDir, reloadTree, flash]
  );

  // ---- wikilink resolution: open by note name (basename without .md) ----
  const openByWikilink = useCallback(
    async (target) => {
      const bare = stripMdExtension(decodeURIComponent(target)).trim();
      if (!bare) return;
      // Match a known file path whose stem (basename without ext) equals target.
      const all = Object.values(childrenByDir).flat();
      const match = all.find((e) => e.type === "file" && stripMdExtension(basenameOf(e.path)) === bare);
      if (match) {
        await openFile(match.path);
        return;
      }
      flash(`No note named “${bare}”.`);
    },
    [childrenByDir, openFile, flash]
  );

  // ---- image paste: write blob to attachments/, insert markdown ----
  const insertImage = useCallback(
    async (blob, suggestedName) => {
      if (!backend) return null;
      const ext = (blob.type.split("/")[1] || "png").split("+")[0];
      const name = suggestedName || `Pasted-${Date.now()}.${ext}`;
      const rel = `attachments/${name}`;
      try {
        await backend.writeBlob(rel, blob);
      } catch (e) {
        flash(`Could not save image: ${e.message}`);
        return null;
      }
      await reloadTree();
      return rel;
    },
    [backend, reloadTree, flash]
  );

  // ---- resolve a relative/attachment image src → blob URL (browser only) ----
  const resolveImageSrc = useCallback(
    async (path) => {
      if (!backend || !backend.readBlob) return null;
      const cached = blobCache.current.get(path);
      if (cached) return cached;
      try {
        const blob = await backend.readBlob(path);
        const url = URL.createObjectURL(blob);
        blobCache.current.set(path, url);
        return url;
      } catch {
        return null;
      }
    },
    [backend]
  );

  // Revoke blob cache when the vault changes.
  useEffect(() => {
    blobCache.current.forEach((u) => URL.revokeObjectURL(u));
    blobCache.current = new Map();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, rootHandle]);

  // ---- scratchpad extras ----
  const exportNotes = useCallback(async () => {
    const files = scratchpad.allFiles();
    if (!files.length) {
      flash("No scratch notes to export.");
      return;
    }
    for (const f of files) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([f.content], { type: "text/markdown" }));
      a.download = basenameOf(f.path);
      a.click();
      URL.revokeObjectURL(a.href);
    }
    flash(`Exported ${files.length} note(s).`);
  }, [flash]);

  const clearData = useCallback(async () => {
    const ok = await runConfirm({
      title: "Clear all local data",
      body: "Wipes the Scratchpad, any saved vault link, theme and session data in this browser. Reloads the page.",
      okLabel: "Clear & reload",
      danger: true,
    });
    if (!ok) return;
    scratchpad.clear();
    await handleStore.clear().catch(() => {});
    localStorage.removeItem("theme");
    try {
      indexedDB.deleteDatabase("obsidian-web");
    } catch {}
    location.reload();
  }, [runConfirm]);

  // ---- global hotkeys: Ctrl/Cmd+S save, Cmd+K palette ----
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (activePath) save();
      } else if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activePath, save]);

  const value = {
    mode,
    backend,
    vaultLabel,
    childrenByDir,
    expanded,
    activePath,
    activeContent,
    savedContent,
    dirty,
    filter,
    setFilter,
    selectedDir,
    setSelectedDir,
    view,
    setView,
    theme,
    toggleTheme: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
    status,
    paletteOpen,
    setPaletteOpen,
    prompt,
    setPrompt,
    confirm,
    setConfirm,
    // actions
    openScratchpad,
    openBrowser,
    closeVault,
    loadDir,
    toggleDir,
    reloadTree,
    openFile,
    openByWikilink,
    setContent,
    save,
    newFile,
    newFolder,
    deleteFile,
    deleteFolder,
    moveEntry,
    rename,
    insertImage,
    resolveImageSrc,
    exportNotes,
    clearData,
    defaultParent,
  };

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}
