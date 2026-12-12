import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import process from "node:process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const version = (JSON.parse(readFileSync(here("./package.json"), "utf8")) as { version: string }).version;

// `vite build --mode web` makes Lumen for the browser: every Tauri module is swapped for a web
// version in src/web (SQLite in WebAssembly, files in IndexedDB, browser notifications...).
const plugins = ["api/app", "api/window", "api/event", "plugin-notification", "plugin-updater", "plugin-process", "plugin-opener", "plugin-dialog"];
const webAliases = [
  { find: /^@tauri-apps\/api\/core$/, replacement: here("./src/web/tauri-core.ts") },
  ...plugins.map((m) => ({ find: new RegExp(`^@tauri-apps/${m}$`), replacement: here("./src/web/tauri-plugins.ts") })),
];

const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],

  resolve: {
    // @lumen/shared is linked from ../shared; use one copy of its peer libraries.
    dedupe: ["drizzle-orm", "zod", "react", "react-dom", "@blocknote/core", "fflate"],
    alias: mode === "web" ? webAliases : [],
  },
  define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(version) },
  // SQLite's WebAssembly build finds its .wasm file next to itself; Vite must not pre-bundle it.
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
  worker: { format: "es" as const },
  build: mode === "web" ? { outDir: "dist-web", target: "es2022" } : undefined,

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    fs: { allow: [".", "../shared"] },
    // 3. tell Vite to ignore watching `src-tauri`
    watch: { ignored: ["**/src-tauri/**"] },
  },
}));
