import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("monaco-editor")) return "vendor-monaco";
          if (id.includes("@xterm/")) return "vendor-xterm";
          if (id.includes("mermaid") || id.includes("cytoscape") || id.includes("d3-")) {
            return "vendor-diagrams";
          }
          if (id.includes("react-markdown") || id.includes("remark-") || id.includes("rehype-") || id.includes("unified") || id.includes("micromark")) {
            return "vendor-markdown";
          }
          if (id.includes("@radix-ui/")) return "vendor-radix";
          if (id.includes("motion") || id.includes("framer-motion")) return "vendor-motion";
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
