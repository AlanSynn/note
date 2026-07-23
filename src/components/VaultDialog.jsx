import { Modal, Button } from "@alansynn/design";
import { FolderOpen, NotebookPen } from "lucide-react";
import { useVault } from "../vault.jsx";

// Shown when no vault is open. Pick a local folder (Browser mode) or open the
// Scratchpad. Non-dismissable — you must choose (or it re-appears on reload).
export default function VaultDialog() {
  const v = useVault();
  if (v.mode !== null) return null;

  return (
    <Modal
      open
      onOpenChange={() => {}}
      title="Open a vault"
      description="Pick a local vault folder to edit directly, or open the Scratchpad for quick notes that live only in this browser."
      size="md"
      hideClose
    >
      <div className="mt-2 flex flex-col gap-2">
        <Button variant="primary" size="lg" onClick={() => v.openBrowser()}>
          <FolderOpen size={18} /> Choose local vault
        </Button>
        <Button variant="secondary" size="lg" onClick={() => v.openScratchpad()}>
          <NotebookPen size={18} /> Open Scratchpad
        </Button>
      </div>
      <p className="mt-4 text-xs text-faint leading-relaxed">
        Browser mode uses the File System Access API — Chrome, Edge or Brave. The Scratchpad stores notes in
        this browser&apos;s localStorage (no cross-device sync); export them or copy them into your vault later.
      </p>
    </Modal>
  );
}
