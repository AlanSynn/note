import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";

// package.json is "type": "commonjs"; read the version without a JSON import.
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// NOTE: `public/` is the legacy zero-build app and is intentionally NOT the
// Vite publicDir — it stays intact so the live GitHub Pages deploy never breaks.
// Static assets for the React build live in `app-static/`.
export default defineConfig({
  base: "./",
  publicDir: "app-static",
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: "dist",
    // We ship a strict CSP via <meta> (script-src 'self'); the module-preload
    // polyfill injects an inline script the CSP would block — disable it.
    modulePreload: { polyfill: false },
  },
  server: { port: 5174, strictPort: true },
});
