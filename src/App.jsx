import { VaultProvider, useVault } from "./vault.jsx";
import Sidebar from "./components/Sidebar.jsx";
import Topbar from "./components/Topbar.jsx";
import EditorPane from "./components/EditorPane.jsx";
import Statusbar from "./components/Statusbar.jsx";
import VaultDialog from "./components/VaultDialog.jsx";
import SyncDialog from "./components/SyncDialog.jsx";
import PromptDialog from "./components/PromptDialog.jsx";
import CommandPalette from "./components/CommandPalette.jsx";
import PresentOverlay from "./components/PresentOverlay.jsx";

function Shell() {
  const v = useVault();
  if (v.mode === null) return null;
  return (
    <div className="grid h-full grid-cols-1 grid-rows-[42vh_minmax(0,1fr)] overflow-hidden sm:grid-cols-[280px_1fr] sm:grid-rows-[minmax(0,1fr)]">
      <Sidebar />
      <main className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden">
        <Topbar />
        <div className="min-h-0 overflow-hidden">
          <EditorPane />
        </div>
        <Statusbar />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <VaultProvider>
      <Shell />
      <VaultDialog />
      <SyncDialog />
      <PromptDialog />
      <CommandPalette />
      <PresentOverlay />
    </VaultProvider>
  );
}
