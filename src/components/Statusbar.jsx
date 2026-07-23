import { Button } from "@alansynn/design";
import { Code, Sun, Moon, Trash2 } from "lucide-react";
import { useVault } from "../vault.jsx";

const APP_VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "";

export default function Statusbar() {
  const v = useVault();

  return (
    <footer className="flex items-center gap-3 border-t border-border bg-surface px-4 py-1.5 text-xs text-muted">
      <span className="truncate">{v.status}</span>

      <div className="ml-auto flex items-center gap-3">
        {v.mode === "scratch" && (
          <button
            className="text-muted transition-colors hover:text-text"
            onClick={v.exportNotes}
            title="Download every Scratchpad note as a .md file"
          >
            Export notes
          </button>
        )}
        <button
          className="flex items-center gap-1 text-muted transition-colors hover:text-danger"
          onClick={v.clearData}
          title="Wipe all notes, links and tokens stored in this browser"
        >
          <Trash2 size={13} /> Clear data
        </button>
        <span className="text-faint">v{APP_VERSION}</span>
        <a
          className="flex items-center gap-1 text-muted transition-colors hover:text-text"
          href="https://github.com/AlanSynn/note"
          target="_blank"
          rel="noreferrer noopener"
          title="Source on GitHub"
        >
          <Code size={13} />
        </a>
        <button
          className="flex items-center gap-1 text-muted transition-colors hover:text-text"
          onClick={v.toggleTheme}
          title="Toggle dark / light"
        >
          {v.theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
        </button>
      </div>
    </footer>
  );
}
