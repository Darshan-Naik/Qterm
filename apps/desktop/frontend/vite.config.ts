import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { smallWindowsStaySmall } from "./build/smallWindows";

export default defineConfig({
  plugins: [react(), tailwindcss(), smallWindowsStaySmall()],
  resolve: {
    alias: [
      { find: /^@(?=\/)/, replacement: path.resolve(__dirname, "./src") },
      // The bindings are generated against Wails' runtime. The page has its own
      // in its place, so that it runs without Wails too: see src/engine.
      { find: /^@wailsio\/runtime$/, replacement: path.resolve(__dirname, "./src/engine/runtime.ts") },
      { find: "@wails/runtime", replacement: path.resolve(__dirname, "./node_modules/@wailsio/runtime/dist/index.js") },
    ],
  },
  build: {
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, "index.html"),
        // The notch is a page of its own, so its windows never load the app.
        notch: path.resolve(__dirname, "notch.html"),
        // The app's page again, for a browser: it starts with another link.
        browser: path.resolve(__dirname, "browser.html"),
      },
      output: {
        manualChunks(id) {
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
});
