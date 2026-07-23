// Path helpers shared by every storage backend. Pure, no DOM.

export const IGNORED_DIRS = new Set([".obsidian", ".git", "node_modules", ".trash", ".DS_Store"]);

export function shouldIgnoreName(name) {
  if (!name) return true;
  if (name === ".DS_Store") return true;
  return IGNORED_DIRS.has(name);
}

export function joinPath(a, b) {
  if (!a) return b;
  if (!b) return a;
  return `${a}/${b}`;
}

export function splitPath(relPath) {
  return (relPath || "")
    .replaceAll("\\", "/")
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function normalizeDir(dir) {
  if (!dir || dir === "/") return "";
  return (dir || "").replaceAll(/\/+$/g, "");
}

export function basenameOf(relPath) {
  const s = (relPath || "").replaceAll(/\/+$/g, "");
  const idx = s.lastIndexOf("/");
  return idx === -1 ? s : s.slice(idx + 1);
}

export function parentDirOf(relPath) {
  const parts = splitPath(relPath);
  parts.pop();
  return parts.join("/");
}

export function stripMdExtension(pathStr) {
  const s = (pathStr || "").toString();
  return s.toLowerCase().endsWith(".md") ? s.slice(0, -3) : s;
}

export function hasExtension(pathStr) {
  const base = basenameOf(pathStr);
  return base.includes(".") && !base.startsWith(".");
}
