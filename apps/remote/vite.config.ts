import { defineConfig, mergeConfig } from "vite";
import { qtermPages } from "../../packages/ui/build/vite";

/** An engine on this computer, to work on the page with: `pnpm engine` prints its address. */
const engine = process.env.QTERM_ENGINE ?? "http://127.0.0.1:19540";

export default defineConfig(
  mergeConfig(qtermPages(__dirname, ["index"]), {
    server: {
      proxy: {
        // The engine takes only pages of its own, so here this one passes for one.
        "/engine": { target: engine, ws: true, changeOrigin: true, headers: { Origin: engine } },
      },
    },
  }),
);
