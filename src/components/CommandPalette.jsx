import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, TextField } from "@alansynn/design";
import {
  FilePlus2,
  FolderPlus,
  Sun,
  Moon,
  RefreshCw,
  LogOut,
  Download,
  Pencil,
  SplitSquareHorizontal,
  BookOpen,
  Presentation,
  Maximize2,
  FileText,
} from "lucide-react";
import { useVault } from "../vault.jsx";

export default function CommandPalette() {
  const v = useVault();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (v.paletteOpen) {
      setQ("");
      setSel(0);
      const id = setTimeout(() => inputRef.current?.focus(), 40);
      return () => clearTimeout(id);
    }
  }, [v.paletteOpen]);

  const commands = useMemo(() => {
    const cmds = [
      { id: "new-file", label: "New file", icon: FilePlus2, run: () => v.newFile() },
      { id: "new-folder", label: "New folder", icon: FolderPlus, run: () => v.newFolder() },
      { id: "view-edit", label: "View: editor", icon: Pencil, run: () => v.setView("edit") },
      { id: "view-split", label: "View: split", icon: SplitSquareHorizontal, run: () => v.setView("split") },
      { id: "view-read", label: "View: read only", icon: BookOpen, run: () => v.setView("read") },
      { id: "view-slides", label: "View: slides", icon: Presentation, run: () => v.setView("slides") },
      // Present only when a note is open (matches the disabled Topbar button).
      ...(v.activePath
        ? [{ id: "present", label: "Present as slideshow", icon: Maximize2, run: () => v.setPresentOpen(true) }]
        : []),
      {
        id: "theme",
        label: v.theme === "dark" ? "Switch to light" : "Switch to dark",
        icon: v.theme === "dark" ? Sun : Moon,
        run: () => v.toggleTheme(),
      },
      { id: "switch-vault", label: "Open another vault…", icon: RefreshCw, run: () => v.openBrowser() },
      { id: "close-vault", label: "Close vault", icon: LogOut, run: () => v.closeVault() },
    ];
    if (v.mode === "scratch") {
      cmds.push({ id: "export", label: "Export scratch notes", icon: Download, run: () => v.exportNotes() });
    }
    return cmds;
  }, [v]);

  const files = useMemo(() => {
    const out = [];
    for (const entries of Object.values(v.childrenByDir)) {
      for (const e of entries) {
        if (e.type === "file") out.push({ id: "f:" + e.path, label: e.path, icon: FileText, run: () => v.openFile(e.path) });
      }
    }
    return out;
  }, [v.childrenByDir]);

  const items = useMemo(() => {
    const query = q.trim().toLowerCase();
    const all = [...commands, ...files];
    if (!query) return all;
    return all.filter((it) => it.label.toLowerCase().includes(query));
  }, [q, commands, files]);

  useEffect(() => setSel(0), [q]);

  const run = (item) => {
    if (!item) return;
    v.setPaletteOpen(false);
    item.run();
  };

  const onKey = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(s + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(items[sel]);
    }
  };

  return (
    <Modal open={v.paletteOpen} onOpenChange={v.setPaletteOpen} size="md" hideClose>
      <div className="-mx-2 -mt-1">
        <TextField
          ref={inputRef}
          prefix={<span className="text-xs text-faint">⌘K</span>}
          placeholder="Type a command or search notes…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
        />
        <div className="mt-2 max-h-[min(50vh,360px)] overflow-y-auto">
          {items.length === 0 && <div className="px-3 py-6 text-center text-sm text-faint">No matches.</div>}
          {items.map((item, i) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onMouseEnter={() => setSel(i)}
                onClick={() => run(item)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                  i === sel ? "bg-primary-soft text-text" : "text-soft hover:bg-surface-2"
                }`}
              >
                <Icon size={15} className="shrink-0 text-faint" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
