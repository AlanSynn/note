import { Button, SegmentedControl, IconButton } from "@alansynn/design";
import { Save, Pencil, SplitSquareHorizontal, BookOpen, RefreshCw, Presentation, Maximize2 } from "lucide-react";
import { useVault } from "../vault.jsx";
import { basenameOf } from "../lib/paths.mjs";

export default function Topbar() {
  const v = useVault();
  const hasFile = !!v.activePath;
  const syncing = v.syncStatus === "syncing";

  return (
    <header className="flex items-center gap-3 border-b border-border bg-surface px-4 py-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
        <span className="shrink-0 text-faint">Note</span>
        <span className="truncate font-medium text-text">
          {hasFile ? v.activePath : "—"}
        </span>
        {v.dirty && (
          <span
            className="shrink-0 text-primary"
            title="Unsaved changes"
            aria-label="Unsaved changes"
          >
            ●
          </span>
        )}
      </div>

      <SegmentedControl
        size="sm"
        value={v.view}
        onValueChange={v.setView}
        items={[
          { value: "edit", label: <Pencil size={15} /> },
          { value: "split", label: <SplitSquareHorizontal size={15} /> },
          { value: "read", label: <BookOpen size={15} /> },
          { value: "slides", label: <Presentation size={15} /> },
        ]}
      />

      <Button
        variant={v.dirty ? "primary" : "secondary"}
        size="sm"
        disabled={!hasFile}
        onClick={() => v.save()}
        title="Save (Ctrl/Cmd+S)"
      >
        <Save size={15} /> Save
      </Button>

      <IconButton
        variant="secondary"
        size="sm"
        disabled={!hasFile}
        onClick={() => v.setPresentOpen(true)}
        title="Present as slideshow (Alt+P)"
        aria-label="Present as slideshow"
      >
        <Maximize2 size={15} />
      </IconButton>

      {v.mode === "scratch" && (
        <IconButton
          variant="secondary"
          size="sm"
          onClick={() => v.setSyncOpen(true)}
          title="Sync Scratchpad across devices"
          aria-label="Sync Scratchpad"
        >
          <RefreshCw size={15} className={syncing ? "animate-spin" : ""} />
        </IconButton>
      )}
    </header>
  );
}
