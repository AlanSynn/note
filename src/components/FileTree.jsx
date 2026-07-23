import { useMemo, useState } from "react";
import { ChevronRight, FileText, Folder, FolderOpen, X } from "lucide-react";
import { useVault } from "../vault.jsx";
import { basenameOf, normalizeDir, parentDirOf } from "../lib/paths.mjs";

// Drag payload MIME. Checked in dragover (via .types) so non-note drags are
// ignored, and read back in drop to recover the source {path,type}.
const DRAG_MIME = "application/x-note";

function Row({
  depth,
  active,
  dropTarget,
  dim,
  draggable,
  onClick,
  onDoubleClick,
  onKeyDown,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  dataPath,
  children,
}) {
  return (
    <div
      role="treeitem"
      tabIndex={0}
      data-path={dataPath}
      draggable={draggable}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`group flex cursor-pointer items-center gap-1.5 rounded-md py-1 pr-1.5 text-sm transition-colors ${
        active
          ? "bg-primary-soft text-text"
          : dropTarget
          ? "bg-primary-soft text-text ring-1 ring-primary"
          : dim
          ? "text-faint"
          : "text-soft hover:bg-surface-2"
      }`}
      style={{ paddingLeft: 8 + depth * 14 }}
    >
      {children}
    </div>
  );
}

function TreeNode({ entry, depth, dropTarget, setDropTarget }) {
  const v = useVault();
  const dirPath = normalizeDir(entry.path);
  const isOpen = entry.type === "dir" && v.expanded.has(dirPath);
  const isActive = v.activePath === entry.path;
  const isSelectedDir = entry.type === "dir" && v.selectedDir === dirPath;
  // Dropping on a folder moves into it; dropping on a file moves into its parent.
  const dropDest = entry.type === "dir" ? dirPath : parentDirOf(entry.path);

  const onDragStart = (e) => {
    // don't start a drag from the chevron / delete buttons — let those click
    if (e.target.closest("button")) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ path: entry.path, type: entry.type }));
  };
  const onDragOver = (e) => {
    if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dropTarget !== entry.path) setDropTarget(entry.path);
  };
  const onDrop = (e) => {
    if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
    e.preventDefault();
    e.stopPropagation(); // keep the root drop zone from double-handling
    setDropTarget(null);
    const raw = e.dataTransfer.getData(DRAG_MIME);
    if (!raw) return;
    let src;
    try {
      src = JSON.parse(raw);
    } catch {
      return;
    }
    v.moveEntry(src, dropDest);
  };

  // Keyboard tree navigation: ↑/↓ move focus, Enter opens/toggles, ←/→ collapse
  // / expand, F2 rename, Delete/Backspace delete.
  const onKeyDown = (e) => {
    const items = Array.from(document.querySelectorAll('[role="treeitem"]'));
    const idx = items.indexOf(e.currentTarget);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[idx + 1]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[idx - 1]?.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (entry.type === "file") v.openFile(entry.path);
      else v.toggleDir(entry.path);
    } else if (e.key === "ArrowRight") {
      if (entry.type === "dir") {
        e.preventDefault();
        if (!isOpen) v.toggleDir(entry.path);
        else items[idx + 1]?.focus();
      }
    } else if (e.key === "ArrowLeft") {
      if (entry.type === "dir" && isOpen) {
        e.preventDefault();
        v.toggleDir(entry.path);
      } else {
        const parent = parentDirOf(entry.path);
        if (parent) {
          e.preventDefault();
          items.find((el) => el.getAttribute("data-path") === parent)?.focus();
        }
      }
    } else if (e.key === "F2") {
      e.preventDefault();
      v.rename(entry);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      if (entry.type === "file") v.deleteFile(entry.path);
      else v.deleteFolder(entry.path);
    }
  };

  if (entry.type === "dir") {
    return (
      <div>
        <Row
          depth={depth}
          dim={!isOpen}
          active={isSelectedDir}
          dropTarget={dropTarget === entry.path}
          draggable
          dataPath={entry.path}
          onClick={() => v.setSelectedDir(dirPath)}
          onDoubleClick={() => v.rename(entry)}
          onKeyDown={onKeyDown}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDragEnd={() => setDropTarget(null)}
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
          {isOpen ? (
            <FolderOpen size={15} className="shrink-0 text-primary" />
          ) : (
            <Folder size={15} className="shrink-0 text-faint" />
          )}
          <span className="truncate">{entry.name}</span>
          <button
            className="shrink-0 rounded p-0.5 text-faint opacity-0 transition-opacity hover:text-danger group-hover:opacity-100"
            onClick={(e) => {
              e.stopPropagation();
              v.deleteFolder(entry.path);
            }}
            title="Delete folder"
            aria-label={`Delete ${entry.name}`}
          >
            <X size={13} />
          </button>
        </Row>
        {isOpen &&
          (v.childrenByDir[dirPath] || []).map((child) => (
            <TreeNode
              key={child.path}
              entry={child}
              depth={depth + 1}
              dropTarget={dropTarget}
              setDropTarget={setDropTarget}
            />
          ))}
      </div>
    );
  }

  return (
    <Row
      depth={depth}
      active={isActive}
      dropTarget={dropTarget === entry.path}
      draggable
      dataPath={entry.path}
      onClick={() => v.openFile(entry.path)}
      onDoubleClick={() => v.rename(entry)}
      onKeyDown={onKeyDown}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={() => setDropTarget(null)}
    >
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
  const [dropTarget, setDropTarget] = useState(null);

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
        {flat.length === 0 && (
          <div className="px-2 py-4 text-center text-sm text-faint">No matching files.</div>
        )}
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

  // Empty-tree / root drop zone → move into the selected folder (or vault root).
  const onRootDragOver = (e) => {
    if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };
  const onRootDrop = (e) => {
    if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
    e.preventDefault();
    setDropTarget(null);
    const raw = e.dataTransfer.getData(DRAG_MIME);
    if (!raw) return;
    let src;
    try {
      src = JSON.parse(raw);
    } catch {
      return;
    }
    v.moveEntry(src, v.selectedDir || "");
  };

  return (
    <div className="flex min-h-[80px] flex-col gap-0.5 p-2" onDragOver={onRootDragOver} onDrop={onRootDrop}>
      {root.length === 0 && <div className="px-2 py-6 text-center text-sm text-faint">No files yet.</div>}
      {root.map((e) => (
        <TreeNode key={e.path} entry={e} depth={0} dropTarget={dropTarget} setDropTarget={setDropTarget} />
      ))}
    </div>
  );
}
