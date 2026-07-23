import { Modal, Button } from "@alansynn/design";
import { FolderOpen, NotebookPen, ExternalLink } from "lucide-react";
import { useVault } from "../vault.jsx";
import { IS_EXTENSION, HOSTED_APP_URL } from "../lib/env.mjs";

// Shown when no vault is open. Pick a local folder (Browser mode) or open the
// Scratchpad. Non-dismissable — you must choose (or it re-appears on reload).
//
// Extension context: the new tab lands on the Scratchpad automatically, so this
// dialog only appears if the vault is later closed. There the local-folder
// picker is replaced with a link to the hosted web app (the File System Access
// directory picker is unreliable from chrome-extension:// pages).
export default function VaultDialog() {
  const v = useVault();
  if (v.mode !== null) return null;

  if (IS_EXTENSION) {
    return (
      <Modal
        open
        onOpenChange={() => {}}
        title="note — new tab"
        description="Quick notes that live in this browser. Open the full vault editor on the web to edit a local folder."
        size="md"
        hideClose
      >
        <div className="mt-2 flex flex-col gap-2">
          <Button variant="primary" size="lg" onClick={() => v.openScratchpad()}>
            <NotebookPen size={18} /> Open Scratchpad
          </Button>
          <Button
            variant="secondary"
            size="lg"
            onClick={() => window.open(HOSTED_APP_URL, "_blank", "noopener")}
          >
            <ExternalLink size={18} /> Edit a local vault on the web
          </Button>
        </div>
        <p className="mt-4 text-xs text-faint leading-relaxed">
          The Scratchpad stores notes in this browser&apos;s storage (no cross-device sync); export
          them or copy them into your vault later. Editing a local vault folder needs the web app —
          the folder picker isn&apos;t available inside the extension.
        </p>
      </Modal>
    );
  }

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
