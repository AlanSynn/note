import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Dedicated build config for the Chrome extension. It produces a self-contained
// `extension/` folder (index.html + bundled assets + manifest.json + icons) that
// is loaded via chrome://extensions → "Load unpacked". It does NOT touch `dist/`
// (the GitHub Pages artifact), so the web deploy is unaffected.
//
// Why a separate config (not a flag on vite.config.mjs): the extension needs its
// own publicDir (manifest.json + PNG icons must NOT leak into the web `dist/`)
// and its own outDir. Sharing app-static/ would copy the manifest into the
// gh-pages site root on every web build.

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// The web index.html CSP <meta> allows the Cloudflare analytics beacon
// (https://static.cloudflareinsights.com), which an extension must not load.
// Extension pages ignore <meta> CSP anyway (the manifest CSP governs) — but
// rewrite the meta to the extension's real policy so the artifact is honest if
// it is ever served as a plain page. The only remote host allowed is
// https://api.github.com, used solely for user-initiated Scratchpad Gist sync.
const EXT_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://api.github.com; base-uri 'self'; form-action 'self'; object-src 'none';";

function cleanExtCsp() {
  return {
    name: "clean-ext-csp",
    transformIndexHtml(html) {
      // Match the CSP <meta> regardless of attribute order or quote style, so a
      // reformatted index.html can't silently ship the web CSP (Cloudflare beacon
      // et al.) into the extension artifact. Fail loud if the meta is missing.
      const re = /<meta\s[^>]*http-equiv=(["'])Content-Security-Policy\1[^>]*>/;
      if (!re.test(html)) {
        throw new Error("[ext] CSP <meta> tag not found in index.html — refusing to ship an unscrubbed policy");
      }
      return html.replace(re, `<meta http-equiv="Content-Security-Policy" content="${EXT_CSP}" />`);
    },
  };
}

// manifest.json ships from app-static-ext/ with a placeholder version; stamp the
// real version from package.json after Vite copies it into extension/. Path is
// resolved relative to this config file (CWD-independent) and any error fails the
// build — a missing/un-stamped manifest must never ship silently.
function stampManifestVersion() {
  return {
    name: "stamp-manifest-version",
    closeBundle() {
      const p = resolve(dirname(fileURLToPath(import.meta.url)), "extension", "manifest.json");
      const m = JSON.parse(readFileSync(p, "utf8"));
      m.version = pkg.version;
      writeFileSync(p, JSON.stringify(m, null, 2) + "\n");
      console.log(`[ext] stamped manifest version ${pkg.version}`);
    },
  };
}

export default defineConfig({
  base: "./",
  publicDir: "app-static-ext",
  plugins: [react(), tailwindcss(), cleanExtCsp(), stampManifestVersion()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    outDir: "extension",
    // Never emit source maps (no need, and avoids leaking source in the artifact).
    sourcemap: false,
    // CSP script-src is 'self'; the module-preload polyfill injects an inline
    // script that would violate it — disable it (same as the web build).
    modulePreload: { polyfill: false },
  },
});
