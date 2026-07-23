import { Button, TextField } from "@alansynn/design";
import { Search, FilePlus2, FolderPlus, RefreshCw, LogOut } from "lucide-react";
import { useVault } from "../vault.jsx";
import FileTree from "./FileTree.jsx";

export default function Sidebar() {
  const v = useVault();

  return (
    <aside className="flex h-full min-h-0 w-full flex-col border-r border-border bg-bg-soft">
      <div className="flex flex-col gap-2.5 border-b border-border p-3">
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate font-display text-sm font-semibold text-text">{v.vaultLabel}</span>
            {v.mode === "scratch" && (
              <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary">
                local
              </span>
            )}
          </div>
          {v.mode === "browser" && (
            <Button variant="ghost" size="sm" onClick={() => v.openBrowser()} title="Open a different vault">
              <RefreshCw size={14} />
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => v.closeVault()} title="Close vault">
            <LogOut size={14} />
          </Button>
        </div>

        <TextField
          prefix={<Search size={15} className="text-faint" />}
          placeholder="Search files…"
          value={v.filter}
          onChange={(e) => v.setFilter(e.target.value)}
          inputSize="sm"
        />

        <div className="flex gap-2">
          <Button variant="secondary" size="sm" className="flex-1" onClick={() => v.newFile()}>
            <FilePlus2 size={15} /> New file
          </Button>
          <Button variant="secondary" size="sm" className="flex-1" onClick={() => v.newFolder()}>
            <FolderPlus size={15} /> Folder
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <FileTree />
      </div>
    </aside>
  );
}
