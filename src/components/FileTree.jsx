import { useMemo } from "react";
import { ChevronRight, FileText, Folder, FolderOpen, X } from "lucide-react";
import { useVault } from "../vault.jsx";
import { basenameOf, normalizeDir } from "../lib/paths.mjs";

function Row({ depth, active, dim, onClick, children }) {
  return (
    <div
      onClick={onClick}
      className={`group flex cursor-pointer items-center gap-1.5 rounded-md py-1 pr-1.5 text-sm transition-colors ${
        active ? "bg-primary-soft text-text" : dim ? "text-faint" : "text-soft hover:bg-surface-2"
      }`}
      style={{ paddingLeft: 8 + depth * 14 }}
    >
      {children}
    </div>
  );
}

function TreeNode({ entry, depth }) {
  const v = useVault();
  const isOpen = v.expanded.has(normalizeDir(entry.path));
  const isActive = v.activePath === entry.path;

  if (entry.type === "dir") {
    return (
      <div>
        <Row
          depth={depth}
          dim={!isOpen}
          active={false}
          onClick={() => v.setSelectedDir(normalizeDir(entry.path))}
        >
          <button
            className="flex shrink-0 items-center text-faint transition-transform"
            style={{ transform: isOpen ? "rotate(90deg)" : "none" }}
            onClick={(e) => {
              e.stopPropagation();
              v.toggleDir(entry.path);
            }}
            aria-label={isOpen ? "Collapse" : "Expand"}
          >
            <ChevronRight size={15} />
          </button>
          {isOpen ? <FolderOpen size={15} className="shrink-0 text-primary" /> : <Folder size={15} className="shrink-0 text-faint" />}
          <span className="truncate">{entry.name}</span>
        </Row>
        {isOpen &&
          (v.childrenByDir[normalizeDir(entry.path)] || []).map((child) => (
            <TreeNode key={child.path} entry={child} depth={depth + 1} />
          ))}
      </div>
    );
  }

  return (
    <Row depth={depth} active={isActive} onClick={() => v.openFile(entry.path)}>
      <span className="w-[15px] shrink-0" />
      <FileText size={15} className={`shrink-0 ${isActive ? "text-primary" : "text-faint"}`} />
      <span className="flex-1 truncate">{entry.name}</span>
      <button
        className="shrink-0 rounded p-0.5 text-faint opacity-0 transition-opacity hover:text-danger group-hover:opacity-100"
        onClick={(e) => {
          e.stopPropagation();
          v.deleteFile(entry.path);
        }}
        title="Delete file"
        aria-label={`Delete ${entry.name}`}
      >
        <X size={13} />
      </button>
    </Row>
  );
}

export default function FileTree() {
  const v = useVault();

  // Filter mode: flatten loaded entries by filename. (Global/full-text search
  // across an unexpanded vault is a post-review feature.)
  const flat = useMemo(() => {
    const q = v.filter.trim().toLowerCase();
    if (!q) return null;
    const out = [];
    for (const entries of Object.values(v.childrenByDir)) {
      for (const e of entries) {
        if (e.type === "file" && e.path.toLowerCase().includes(q)) out.push(e);
      }
    }
    return out;
  }, [v.filter, v.childrenByDir]);

  if (flat) {
    return (
      <div className="flex flex-col gap-0.5 p-2">
        {flat.length === 0 && <div className="px-2 py-4 text-center text-sm text-faint">No matching files.</div>}
        {flat.map((e) => (
          <Row key={e.path} depth={0} active={v.activePath === e.path} onClick={() => v.openFile(e.path)}>
            <FileText size={15} className="shrink-0 text-faint" />
            <span className="truncate">{e.path}</span>
          </Row>
        ))}
      </div>
    );
  }

  const root = v.childrenByDir[""] || [];
  return (
    <div className="flex flex-col gap-0.5 p-2">
      {root.length === 0 && <div className="px-2 py-6 text-center text-sm text-faint">No files yet.</div>}
      {root.map((e) => (
        <TreeNode key={e.path} entry={e} depth={0} />
      ))}
    </div>
  );
}
