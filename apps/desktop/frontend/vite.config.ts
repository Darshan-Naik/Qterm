import path from "node:path";
import { defineConfig, mergeConfig } from "vite";
import { smallWindowsStaySmall } from "../../../packages/ui/build/smallWindows";
import { qtermPages } from "../../../packages/ui/build/vite";

// The Mac app's pages: its window, the notch (a page of its own, so its windows
// never load the app), and the one it serves to a browser on the same Mac.
export default defineConfig(
  mergeConfig(qtermPages(__dirname, ["index", "notch", "browser"]), {
    plugins: [smallWindowsStaySmall()],
    resolve: {
      alias: [
        // The real one, for src/wailsLink.ts alone.
        { find: "@wails/runtime", replacement: path.join(__dirname, "node_modules/@wailsio/runtime/dist/index.js") },
      ],
    },
  }),
);
