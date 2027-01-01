import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { UserConfig } from "vite";

const ui = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * What every app that shows Qterm's page builds it with. `dir` is the app's own
 * folder, and `pages` its HTML files there, by name. An app adds its entries and
 * its link to the engine, and nothing of the page.
 */
export function qtermPages(dir: string, pages: readonly string[]) {
  return {
    plugins: [react(), tailwindcss()],
    publicDir: path.join(ui, "public"),
    resolve: {
      alias: [
        // One React, from packages/ui's own install: a stale copy at the repo root
        // or another workspace package must never own the hook dispatcher.
        { find: /^react($|\/)/, replacement: `${path.join(ui, "node_modules/react")}$1` },
        { find: /^react-dom($|\/)/, replacement: `${path.join(ui, "node_modules/react-dom")}$1` },
        { find: /^@(?=\/)/, replacement: path.join(ui, "src") },
        // What the engine answers to, generated from its Go code and kept with it.
        { find: /^@bindings(?=\/)/, replacement: path.resolve(ui, "../../apps/desktop/frontend/bindings") },
        // They are generated against Wails' runtime. The page has its own in its
        // place, so that it runs without Wails too: see src/engine.
        { find: /^@wailsio\/runtime$/, replacement: path.join(ui, "src/engine/runtime.ts") },
      ],
    },
    build: {
      rollupOptions: {
        input: Object.fromEntries(pages.map((name) => [name, path.join(dir, `${name}.html`)])),
        output: {
        manualChunks(id: string) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("monaco-editor")) return "vendor-monaco";
          if (id.includes("@xterm/")) return "vendor-xterm";
          if (
            (id.includes("/shiki/") || id.includes("/@shikijs/")) &&
            !id.includes("/langs/") &&
            !id.includes("@shikijs/langs")
          ) {
            return "vendor-shiki";
          }
          if (id.includes("/pele/")) return "vendor-diagrams";
          if (id.includes("/marked/") || id.includes("/dompurify/")) return "vendor-markdown";
          if (id.includes("@radix-ui/")) return "vendor-radix";
          if (id.includes("/motion/") || id.includes("/framer-motion/")) return "vendor-motion";
          if (id.includes("cmdk") || id.includes("@tanstack/")) return "vendor-ui-utils";
          if (id.includes("/react/") || id.includes("/react-dom/") || id.includes("scheduler")) {
            return "vendor-react";
          }
          return undefined;
        },
        },
      },
    },
  } satisfies UserConfig;
}
