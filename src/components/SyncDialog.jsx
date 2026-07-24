import { useState } from "react";
import { Modal, Button, TextField, Switch, StatusMessage, Spinner } from "@alansynn/design";
import { Cloud, CloudOff, KeyRound, RefreshCw, ExternalLink } from "lucide-react";
import { useVault } from "../vault.jsx";

function reltime(ms) {
  if (!ms) return "never";
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

// Sync settings for the Scratchpad: GitHub Gist (web + extension, token-bound)
// and chrome.storage.sync (extension only, Chrome-account-bound). Browser mode
// (a local folder) is not synced — it already lives on disk.
export default function SyncDialog() {
  const v = useVault();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);

  if (!v.syncOpen) return null;

  const connect = async () => {
    setBusy(true);
    await v.connectGist(token);
    setBusy(false);
    setToken("");
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && v.setSyncOpen(false)}
      title="Sync Scratchpad"
      description="Keep your Scratchpad notes across devices. Last-write-wins per note; deletions propagate."
      size="md"
    >
      <div className="mt-2 flex flex-col gap-5">
        {/* GitHub Gist */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-sm font-medium text-text">
            <Cloud size={16} /> GitHub Gist
            {v.gistConnected && (
              <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs text-success">
                connected
              </span>
            )}
          </div>

          {v.gistConnected ? (
            <>
              <p className="text-xs text-muted leading-relaxed">
                Syncing to a private Gist{v.gistId ? ` (${v.gistId.slice(0, 8)}…)` : ""}. Last synced{" "}
                {reltime(v.syncLastSyncedAt)}.
              </p>
              <div className="flex gap-2">
                <Button variant="primary" size="sm" disabled={v.syncStatus === "syncing"} onClick={() => v.syncNow()}>
                  <RefreshCw size={15} /> Sync now
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    v.disconnectGist();
                  }}
                >
                  <CloudOff size={15} /> Disconnect
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-muted leading-relaxed">
                Create a{" "}
                <a
                  className="text-primary underline"
                  href="https://github.com/settings/tokens"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  personal access token
                </a>{" "}
                with <strong>Gists</strong> access — fine-grained: <strong>Account permissions →
                Gists → Read and write</strong>; or classic: the <strong>gist</strong> scope. Then
                paste it here. It is stored only in this browser.
              </p>
              <TextField
                type="password"
                inputSize="md"
                placeholder="github_pat_… / ghp_…"
                value={token}
                prefix={<KeyRound size={15} />}
                onChange={(e) => setToken(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !busy && connect()}
              />
              <Button variant="primary" size="sm" disabled={busy || !token.trim()} onClick={connect}>
                {busy ? <Spinner size={14} /> : <Cloud size={15} />} Connect
              </Button>
            </>
          )}
        </section>

        {/* chrome.storage.sync (extension only) */}
        {v.chromeSyncAvailable && (
          <section className="flex flex-col gap-2 border-t border-border pt-4">
            <label className="flex items-center justify-between gap-3 text-sm font-medium text-text">
              <span className="flex items-center gap-2">
                <RefreshCw size={16} /> Chrome account sync
              </span>
              <Switch checked={v.chromeSyncOn} onCheckedChange={(on) => v.setChromeSync(on)} size="sm" />
            </label>
            <p className="text-xs text-muted leading-relaxed">
              Sync automatically across devices signed into the same Chrome account — no token needed.
              Extension only; ~100&nbsp;KB limit. Notes also stay in this browser’s storage.
            </p>
          </section>
        )}

        {/* status */}
        <div aria-live="polite">
          {v.syncStatus === "error" && v.syncError && (
            <StatusMessage variant="error" size="sm" title="Sync failed">
              {v.syncError}
            </StatusMessage>
          )}
          {v.syncStatus === "syncing" && (
            <p className="flex items-center gap-2 text-xs text-muted">
              <Spinner size={13} /> Syncing…
            </p>
          )}
        </div>

        <p className="flex items-start gap-1 text-xs text-faint leading-relaxed">
          <ExternalLink size={12} className="mt-0.5 shrink-0" />
          The Gist token is your own and lives only in this browser. Use a token
          with Gists access; it never leaves your device except to talk to GitHub.
        </p>
      </div>
    </Modal>
  );
}
