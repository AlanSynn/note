<p align="center">
  <img src="img/note.svg" alt="note" width="96" />
</p>

# note

note is a browser app to browse and edit an Obsidian vault directly in your browser — no install, no backend. It ships as a static site (hostable on **GitHub Pages**).

> **Two codebases live in this repo.**
> - **`public/`** — the original zero-dependency, no-build app. **Legacy fallback only** — it is *not* deployed.
> - **`src/` + Vite** — the **v2 React app**: React 19 + Vite + Tailwind v4 + [`@alansynn/design`](https://www.npmjs.com/package/@alansynn/design) ("Motus"), using Motus's native identity (electric-violet `#7c5cf6` primary) with **light as the default theme**. It builds to `dist/` and **is the live deploy** (the workflow builds `dist/` on push to `main`). The same `src/` also builds to a **Chrome extension** (`extension/`). Run it locally with `npm run dev`.

![Screenshot](img/screenshot.png)

It supports four working modes:

- **Browser mode**: the browser accesses a folder you pick (File System Access API) and edits it directly. This is the real vault editor and works on any static host (Chrome / Edge / Brave).
- **Scratchpad mode**: quick notes saved **in this browser** (`localStorage`). Useful on a shared/conference machine where your vault isn't mounted — jot a note, then **export** it or **copy it into your vault folder** later. Optionally **sync across devices** via a GitHub Gist (web + extension) or your Chrome account (extension only) — see [Sync](#sync-cross-device-scratchpad). (This replaces the old "Demo" mode.)
- **Server mode** (optional, local): a Node.js server reads/writes files on disk in a configured vault folder. Needs the bundled `server.js`; not available on a static host.
- **Dropbox mode** (optional, local): connect to Dropbox and work on a remote vault. Needs server-side OAuth endpoints; hidden on static deployments.

## Features

- Browse vault folders and files (tree view)
- Search files by path/name (client-side filter)
- Create folders and files
- In creation dialogs, press Enter to confirm
- New files must be Markdown (`.md`)
- Edit Markdown with **auto-save** (~1s inactivity) and **Ctrl+S**
- **Preview mode** (basic Markdown → HTML) when not focused; click to edit Markdown
- Non-`.md` files show "File not supported" in preview
- Obsidian **wikilinks** in preview: `[[Note]]`, `[[Note|Alias]]` (click to navigate)
- Basic Markdown tables in preview
- Drag & drop a file onto a folder to move it
- Click a folder to select it (used as default destination for new files/folders)
- Dark / Light mode toggle (persisted in `localStorage`)
- **Scratchpad**: in-browser notes with **Export notes** (download every note as `.md`) and **Copy to folder…** (write notes into a vault folder you pick); optional **cross-device sync** (GitHub Gist, or Chrome account in the extension); **Clear data** wipes all browser-side data for shared machines
- Subtle, consistent UI styling (dark + light)
- Flat, subtle SVG icon set (no external dependencies)
- App logo + favicon
- Footer shows app version (from `/api/config` when a server backend is present, otherwise read from `package.json`)

## Requirements

- For the **v2 React app** (`src/`): Node.js 20+ and npm (Vite 8 build).
- For the **legacy static app** (`public/`) and `npm test`: Node.js 18+.
- For **Browser mode**: Chrome / Edge / Brave (File System Access API).

## Tests

Zero-dependency security tests for the Markdown renderer and link sanitiser:

```bash
npm test
```

Covers the `safeHref` allowlist (scheme + control-char bypass attempts), HTML escaping,
and that raw `<script>`/`javascript:`/`data:` payloads in Markdown are neutralised.

## Development (v2 React app)

The `src/` app is a Vite project. It re-uses the same XSS-safe Markdown engine
and storage backends as the original, ported verbatim — only the view layer was
rebuilt on React + the Motus design system.

```bash
npm install        # one-time: React, Vite, Tailwind v4, @alansynn/design
npm run dev        # dev server at http://localhost:5174
npm run build      # production build → dist/  (web deploy)
npm run build:ext  # production build → extension/  (Chrome extension)
npm run build:all  # both dist/ and extension/
npm run preview    # serve the built dist/ locally
npm test           # security tests for the Markdown renderer (src/lib/markdown.mjs)
```

### Architecture

- `src/lib/markdown.mjs` — the pure, DOM-free Markdown renderer + `safeHref`
  allowlist (ported verbatim; the security boundary, covered by `npm test`).
- `src/lib/stores.mjs` — storage backends: **Scratchpad** (localStorage),
  **Browser** (File System Access API), the IndexedDB handle store, and a
  uniform backend facade.
- `src/lib/paths.mjs` — pure path helpers shared by every backend.
- `src/lib/env.mjs` — runtime context flags: `IS_EXTENSION`
  (`location.protocol === "chrome-extension:"`) and `HOSTED_APP_URL`. Enables a
  single bundle to serve both the web app and the Chrome extension with no build
  flag for app logic.
- `src/lib/sync-merge.mjs` — pure, storage-free merge logic for Scratchpad sync
  (per-note last-write-wins on mtime, deletion tombstones pruned after 30 days).
  Extracted so the LWW/tombstone rules are unit-tested in isolation.
- `src/lib/sync.mjs` — the two no-backend sync transports (GitHub Gist +
  `chrome.storage.sync`) and the `syncNow` orchestrator (pull → reconcile →
  apply → no-op-skip-or-push). Storage/transport only; no React.
- `src/vault.jsx` — the vault state/provider (tree, open file, autosave,
  image handling, theme, `⌘K`/`Ctrl+S` hotkeys, Scratchpad sync wiring; extension
  branches auto-open the Scratchpad on new tab and route Browser mode to the
  hosted web app).
- `src/components/*` — Sidebar, FileTree, EditorPane (edit / split / read),
  Topbar, Statusbar, VaultDialog, CommandPalette.
- `src/index.css` — Tailwind v4 + Motus tokens used natively (electric-violet
  `#7c5cf6` primary); **light theme is the default**, dark available via toggle.
  Light neutrals are overridden to neutral grays (page + sidebar `#f8f8f8`, neutral
  borders) instead of Motus's lavender tints, so chrome reads as a clean white tone;
  pure-white surfaces and the violet primary/accents stay Motus-native.
- `index.html` (repo root) — Vite entry + the strict CSP `<meta>`.
- `app-static/` — Vite `publicDir` (favicon) for the web build. Kept separate
  from `public/` so the legacy deploy is never touched by the build.
- `vite.config.ext.mjs` + `app-static-ext/` — the **extension build** (separate
  Vite config + its own `publicDir`). `app-static-ext/manifest.json` is the MV3
  manifest and `app-static-ext/icon{16,48,128}.png` the required PNG icons. Builds
  to gitignored `extension/`; never touches `dist/`.

### Notes

- **Tailwind must scan the design package.** Motus ships its component class
  names as strings inside `node_modules/@alansynn/design`; Tailwind v4 does not
  scan `node_modules` by default, so `src/index.css` declares
  `@source "../node_modules/@alansynn/design"`. Without it, modals/buttons render
  unstyled and mis-positioned.
- **Editor is the default.** Opening a note shows editor + preview side by side
  (split), not the old "preview first, click to edit" flow. Toggle via the
  topbar or `⌘K`.
- **Tree interactions (v2).** The file tree is a keyboard-navigable ARIA tree:
  ↑/↓ move focus, →/← expand-or-collapse (→ focuses the first child if already
  open, ← jumps to the parent if closed), Enter opens a note or toggles a folder.
  Drag a file **or folder** onto a folder to **move** it (move confirms the
  destination first); drop on empty tree space moves into the selected folder.
  Double-click a row or press **F2** to **rename**; the folder ✕ removes a folder
  **recursively**. Moving/renaming a folder re-keys every note inside it and the
  open note follows the moved entry. There is intentionally no within-folder
  reordering (the legacy app never stored order either).
- **Image paste** (Browser mode): paste an image into the editor → it is written
  to `attachments/` and `![](attachments/…)` is inserted. Relative image paths
  are resolved to blob URLs at render time (the FS-Access file is read and
  swapped in), so vault images render instead of 404-ing against the page URL.
  The Scratchpad cannot store binary, so paste is Browser-only there.
- **CSP** (v2): `script-src 'self'` stays strict; `style-src 'self' 'unsafe-inline'`
  (Radix/motion inline styles); `img-src … blob:` for pasted/resolved images.

## Deployment (GitHub Pages)

The live site is the **v2 React app**. On every push to `main`, the
`.github/workflows/deploy-pages.yml` workflow runs `npm ci` + `npm run build` and deploys
`dist/` to GitHub Pages. The footer version is baked into the bundle from `package.json`
via Vite `define` (`__APP_VERSION__`).

> The original zero-build app still lives in `public/` as a legacy fallback, but it is
> **no longer deployed** — the Vite build never touches it (`app-static/` is the React
> app's `publicDir`).

One-time setup (repo **Settings → Pages → Source = "GitHub Actions"**), then the app
lives at `https://<account>.github.io/<repo>/`.

Because it is a subpath, the Vite build uses `base: "./"` so all asset paths in `dist/`
are relative, and the site works at both the subpath and an apex domain.

On the static deployment:

- **Browser mode** and **Scratchpad mode** are fully available.
- **Server mode** is not (no backend on a static host) — the `/api/*` calls degrade
  gracefully (caught and ignored).
- **Dropbox mode** is hidden (append `?dropbox` to the URL to reveal it) and its API
  calls are blocked by the page's Content-Security-Policy, so it is inert on static.
- A strict CSP is set via a `<meta>` tag (`script-src 'self'`, `connect-src 'self'`, …)
  since GitHub Pages cannot set HTTP headers.

A hosted instance (Browser + Scratchpad modes) is live at
<https://alansynn.com/note/>.

## Chrome extension (new-tab notes)

The same React app also ships as a **Manifest V3 Chrome extension** that overrides
the new-tab page — every new tab opens straight onto the **Scratchpad** for quick
notes that live in that browser. Think of it as `tab-notes`-style new-tab notes,
backed by the same XSS-safe Markdown engine as the web app.

### Build

```bash
npm run build:ext   # → extension/  (index.html + assets + manifest.json + PNG icons)
npm run build:all   # both: web dist/ and extension/
```

`extension/` is the loadable unpacked extension; it is gitignored (build output).
The manifest version is **stamped from `package.json`** during the build
(`app-static-ext/manifest.json` holds a `0.0.0` placeholder on purpose — always
build, never load `app-static-ext/` directly).

### Install (Load unpacked)

1. Run `npm run build:ext`.
2. Open `chrome://extensions`.
3. Enable **Developer mode** (top-right).
4. Click **Load unpacked** → select the repo's `extension/` folder.
5. Open a new tab → the Scratchpad loads. Create/open notes; they persist in the
   extension's own storage.

### Behavior & limitations

- **New tab = Scratchpad.** Auto-opens the Scratchpad; notes are stored in the
  extension's origin (`chrome-extension://<id>`) `localStorage`/`IndexedDB`.
- **Local-vault editing routes to the web app.** The File System Access directory
  picker is unreliable from `chrome-extension://` pages (a known Chromium issue),
  so Browser mode hands off to the hosted web app at <https://alansynn.com/note/>
  via `window.open(..., "noopener")` — it never reaches back into the extension.
- **Single bundle, two contexts.** Runtime detection (`location.protocol ===
  "chrome-extension:"`) decides behavior — no separate app-logic build flag, so
  the extension ships exactly the same XSS-safe code as the web app.
- **Chrome/Edge/Brave only.** The manifest uses `chrome_url_overrides`
  (Chromium-specific); Firefox (`moz-extension:`) is out of scope.

### Extension CSP

Extension pages ignore the `<meta>` CSP — the **manifest**
`content_security_policy.extension_pages` governs, and it is strict:

```
default-src 'self'; script-src 'self';
style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:;
connect-src 'self' https://api.github.com; base-uri 'self'; form-action 'self'; object-src 'none'
```

`script-src 'self'` (no `unsafe-inline`/`unsafe-eval`, no remote hosts) — the
extension loads no remote code. The only non-`self` connect target is
`https://api.github.com`, used solely for user-initiated Scratchpad sync via a
GitHub Gist (see [Sync](#sync-cross-device-scratchpad)). The Cloudflare analytics
beacon allowed by the web build is scrubbed from the extension artifact. The
manifest's sole permission is `storage` (for `chrome.storage.sync` account sync).

## Sync (cross-device Scratchpad)

By default Scratchpad notes live in **this browser only**. Optional **cross-device sync**
keeps the same notes on every device, with **no backend** — the app talks directly to a
remote store you control. Open **Sync** (the ⟳ icon, top-right, Scratchpad mode) to configure.

Two transports, both can be on at once:

- **GitHub Gist** (web **and** extension). Your notes sync to a **private** Gist on your
  GitHub account, authenticated by a **Personal Access Token** you generate (classic or
  fine-grained — both work, see below). Works everywhere the app runs.
- **Chrome account sync** (extension only). Uses `chrome.storage.sync`, which Chrome syncs
  through your signed-in Google account automatically — **zero config, no token**. Capped at
  ~100 KB total (the app chunks the payload to fit).

### Setting up Gist sync

Both token types work, as long as the token has **Gists** access:

- **Fine-grained** (`github_pat_…`) → under **Account permissions**, set **Gists → Read and write**.
- **Classic** (`ghp_…`) → tick the **`gist`** scope.

Steps:

1. On GitHub → **Settings → Developer settings → Personal access tokens** → generate the token
   (fine-grained or classic).
2. Grant it **Gists** access (above). Without this the token is valid but the Gists API returns
   `403` — the most common "GitHub rejected the token" cause.
3. Copy the token and paste it into the Sync dialog → **Connect**.
4. The app validates the token against the GitHub API, then creates (or reuses) a private
   Gist named `note-scratchpad.json`. Its id is remembered so later syncs update the same Gist.

The token is **yours**, stored **only in this browser's `localStorage`**, and used solely to
call `https://api.github.com`. It never leaves your device except in that authenticated call.
Use a token with Gists access; revoke it any time from GitHub (the app forgets it when you
**Disconnect** or **Clear data**).

### How syncing works

- **What syncs:** Scratchpad **text notes only**. **Browser mode** (a local vault folder) is
  intentionally not synced — it already lives on your disk.
- **Conflict policy:** **last-write-wins per note** by edit time (ms). If two devices edit the
  same note, the newer edit wins.
- **Deletions:** propagate via **tombstones**. A note deleted on one device disappears on the
  others after they sync. Tombstones are pruned after **30 days** to bound growth.
- **Cadence:** on open/reconnect it pulls; after each scratch edit it pushes (debounced ~3 s).
  The orchestrator **skips a push when nothing changed**, so an echo of its own write can't
  loop. (Extension) a remote `chrome.storage.sync` change triggers a pull + merge.
- **Quota:** Chrome account sync holds ~100 KB; an oversized Scratchpad fails loudly with a
  message to use Gist or export instead. Gist has no practical limit for notes.

> **Known limitation (last-write-wins):** a delete on one device can be transiently undone by a
> peer that hasn't yet synced that deletion. It self-heals once every device pulls the
> tombstone. This is the usual LWW tradeoff and is documented in `src/lib/sync-merge.mjs`.

## Getting started

> The modes below describe the **legacy `public/` app** (the current deploy, which
> supports all four). The **v2 React app** is Browser + Scratchpad only.

### Server mode (recommended for full Obsidian vault access)

Start the server with a vault:

```bash
node server.js --vault /path/to/your/vault
```

Or via env var:

```bash
OBSIDIAN_VAULT=/path/to/your/vault npm start
```

Open: `http://127.0.0.1:5173`

### Browser mode (no server vault)

Start the server without `OBSIDIAN_VAULT`/`--vault`:

```bash
npm start
```

Open the app, then click **Choose local vault** and select your vault folder.

### Scratchpad mode (in-browser notes)

If your browser (or an automation agent) cannot use the folder picker, or you are on a
shared machine, click **Open Scratchpad** in the “Open a vault” dialog. The Scratchpad
opens `Scratchpad.md` by default and stores notes **in this browser**. They sync across
devices only if you turn on **Sync** (Gist / Chrome account); otherwise they stay local.

Move notes out of the Scratchpad with the toolbar buttons (visible only in Scratchpad mode):

- **Export notes** — downloads every Scratchpad note as a separate `.md` file.
- **Copy to folder…** — writes every note into a vault folder you pick (File System Access
  API; skips files that already exist). Use this to drop scratch notes straight into your
  real vault.

On a shared/conference machine, click **Clear data** in the footer before you walk away —
it wipes the Scratchpad, any saved vault-folder link, the theme, tokens and session data,
then reloads.

### Dropbox mode

To use a vault stored on Dropbox, click **Connect Dropbox** in the “Open a vault” dialog and follow the OAuth flow.
Then pick the vault folder using the built-in Dropbox folder navigator (browse subfolders, go up, and optionally create a new folder).

Server configuration (local or Vercel):

- `DROPBOX_APP_KEY`
- `DROPBOX_APP_SECRET`
- `DROPBOX_REDIRECT_URI` (must be whitelisted in your Dropbox app, e.g. `https://your-domain/dropbox-oauth.html`)

Note: Dropbox file operations are proxied through the app backend (`/api/dropbox/files/*`) to avoid browser CORS limitations.

Troubleshooting:

- If Dropbox connect fails with an HTTP error, check the status bar message (it includes the backend error body when available).
- The Dropbox folder path is a Dropbox path (e.g. `/Apps/ObsidianVault`), not a local path like `/Applications/...`.
- If the folder doesn’t exist, the app can create it for you (optional prompt).

## Contributing (GitHub workflow)

This project uses a simple GitHub collaboration flow: work on a dedicated branch, then open a Pull Request (PR) to merge into `main`.

### 1) Create a working branch

Always branch from `main` and use the `features/my-feature` naming convention:

```bash
git checkout main
git pull --ff-only
git checkout -b features/my-feature
```

### 2) Develop and commit

- Keep changes focused (small PRs are easier to review).
- Use clear commit messages (what/why). If you rewrite history on your branch, use `git push --force-with-lease` (never on `main`).
- Update documentation (`README.md`) when behavior/usage changes.
- Avoid committing personal vault content or secrets (this app is meant to run locally).

### 3) Push and open a Pull Request

```bash
git push -u origin features/my-feature
```

Then on GitHub:

- Open a **Pull Request** from `features/my-feature` → `main`.
- Describe the change, add screenshots if UI changes, and list any manual checks you ran (e.g. `npm start`).
- Request a review and address feedback with follow-up commits.

### 4) Keep your branch up to date (optional)

If `main` moved while you were working:

```bash
git fetch origin
git rebase origin/main
```

## UI behavior

> Describes the **legacy `public/` app**. The **v2 React app** opens notes in an
> editor + preview split by default (toggle via topbar / `⌘K`).

- **Preview vs Edit**
  - When a file is opened, the app shows an HTML preview.
  - Click the preview to switch to Markdown editing.
  - When the editor loses focus, it switches back to preview.
- **Vault controls**
  - Change/Disconnect actions are shown next to the current vault name.
- **Folder selection**
  - Click a folder row (name) to select it.
  - Selecting a folder clears the currently selected file.
  - Creating a new file/folder pre-fills its path using the selected folder.
  - Click the folder icon to expand/collapse.
  - When a folder path is pre-filled (ending with `/`), the cursor is placed at the end (no auto-selection).
- **Saving**
  - Auto-save runs after ~1.2s without typing (when a file is dirty).
  - You can always press **Ctrl+S** (or click **Save**) to save immediately.
- **Moving files**
  - Drag a file from the tree and drop it on a folder to move it there (a confirmation dialog is shown).
  - You can also drop on empty tree space to move into the selected folder (or the vault root if none is selected).
- **Layout**
  - The app fills the viewport: a fixed sidebar (file tree) plus a main pane with a fixed top bar, a scrolling editor/preview, and a status bar pinned to the bottom.
  - Long files scroll inside the editor; the status bar never leaves the viewport. Below 900px width the layout reflows to a stacked sidebar + main pane (the status bar stays pinned).

## Markdown preview support (basic)

The preview is intentionally simple (no external dependencies). It supports:

- Headings (`#` to `####`)
- Paragraphs
- Line breaks inside paragraphs (single newline → line break)
- Bold/italic
- Inline code and fenced code blocks (```…```)
- Blockquotes
- Horizontal rules
- Links: `[label](https://example.com)`
- Images: `![alt](/img/note.svg)`
- Tables (header + separator row)
- Obsidian wikilinks: `[[Note]]`, `[[Note|Alias]]`

Notes:

- Section anchors in wikilinks (e.g. `[[Note#Heading]]`) are ignored for now (the file opens, but it does not scroll).
- Table alignment markers are ignored (rendered as a normal table).

## Security model

- In **Server mode**, file operations are restricted to the configured vault root (prevents `..` path traversal).
- In every mode, some directories are hidden from the tree: `.obsidian`, `.git`, `node_modules`, `.trash`, `.DS_Store`.
- In **Scratchpad mode**, notes are stored in your browser `localStorage` under the `scratchpadV1` key (no disk access until you export/copy them out).
- **Markdown preview is XSS-safe:** links/images are sanitised through an allowlist
  (`http`, `https`, `mailto`, `tel`, `#` fragments) that strips control characters first,
  so payloads like `[x](java<TAB>script:alert(1))` and `data:` images are neutralised
  (covered by `npm test`). All HTML-significant characters are escaped before rendering.
- A strict **Content-Security-Policy** (`script-src 'self'`, `style-src 'self'`,
  `connect-src 'self'`, `object-src 'none'`, …) is delivered via a `<meta>` tag, so even a
  future renderer regression cannot execute injected scripts on a static host.
- **Scratchpad notes are per-browser, per-origin** (`localStorage`/`IndexedDB`) by default;
  cross-device sync is **opt-in** (see [Sync](#sync-cross-device-scratchpad)) and never
  automatic. Treat the Scratchpad as temporary on a shared machine; use **Clear data**
  (footer) before walking away.
- **Cross-device sync is token/account-bound, not server-backed.** Gist sync stores notes
  in a **private** Gist under **your** GitHub account, authenticated by a PAT with **Gists**
  access (fine-grained Account-permission **Gists**, or classic **`gist`** scope) that lives
  only in this browser's `localStorage`; the app calls `https://api.github.com` directly with it. The
  CSP keeps `script-src 'self'` strict, so an injected script still cannot exfiltrate the
  token (it is not reachable from the renderer). Chrome-account sync rides
  `chrome.storage.sync` (no token). **Clear data** wipes the stored token, sync state, and
  the local `chrome.storage.sync` copy.
- **Chrome extension** reuses the exact same XSS-safe bundle as the web app (no new
  render sinks); the manifest CSP `extension_pages` is `default-src 'self';
  script-src 'self'` (no inline/eval/remote), with `connect-src 'self'
  https://api.github.com` for opt-in Gist sync. It declares only the **`storage`**
  permission (for `chrome.storage.sync` account sync) and **no host permissions** — it only
  overrides the new tab. Local-vault editing is handed off to the web app via
  `window.open(..., "noopener")` (the FS-Access picker is unreliable on
  `chrome-extension://` pages). See [Chrome extension](#chrome-extension-new-tab-notes).

## Troubleshooting

- **I still see old UI text / behavior**
  - Hard refresh the page (disable cache).
  - Ensure you restarted the running `node server.js` process.
- **Choose local vault button is disabled**
  - Use Chrome/Edge/Brave and serve the app from `http://127.0.0.1` (recommended).
- **I can’t edit files in Browser mode**
  - The browser will ask for permission to read/write the selected folder. Accept it.

## License

Not specified.
