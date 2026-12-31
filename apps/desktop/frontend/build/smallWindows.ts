import type { Plugin } from "vite";

// Fails the build when one of the small windows would load the editor or the
// terminal as it opens. Each is one more process, up all day for a word and a
// dot, and one import too many costs it a full editor's worth of memory without
// anything looking different. What needs either imports it when it is used.
export const SMALL_WINDOWS = [
  // What every window but the notch starts with.
  "src/main.tsx",
  "src/notch.tsx",
  "features/quick-entry/QuickEntry.tsx",
  "features/bot-overlay/BotBubble.tsx",
  "features/bot-overlay/BotOverlayChat.tsx",
  "features/bot-overlay/BotOverlayMenu.tsx",
  "features/bot-overlay/BotOverlayNote.tsx",
  "features/bot-overlay/BotPicker.tsx",
];
const HEAVY = /node_modules\/(monaco-editor|@xterm)\//;

const short = (id: string) => id.replace(/^.*\/(src|node_modules)\//, "").replace(/\?.*$/, "");

export function smallWindowsStaySmall(): Plugin {
  return {
    name: "small-windows-stay-small",
    apply: "build",
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
      const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));

      // The imports that lead from a module to a heavy one, to name in the error.
      const trail = (from: string): string | null => {
        const cameFrom = new Map<string, string | null>([[from, null]]);
        for (const id of cameFrom.keys()) {
          if (HEAVY.test(id)) {
            const path: string[] = [];
            for (let at: string | null = id; at; at = cameFrom.get(at) ?? null) path.unshift(short(at));
            return path.join(" > ");
          }
          for (const next of this.getModuleInfo(id)?.importedIds ?? []) if (!cameFrom.has(next)) cameFrom.set(next, id);
        }
        return null;
      };

      const problems: string[] = [];
      for (const surface of SMALL_WINDOWS) {
        const entry = chunks.find((chunk) => chunk.moduleIds.some((id) => id.endsWith(surface)));
        const module = entry?.moduleIds.find((id) => id.endsWith(surface));
        if (!entry || !module) {
          problems.push(`${surface} isn't in the build: update SMALL_WINDOWS in build/smallWindows.ts`);
          continue;
        }
        // Every chunk the browser fetches with it, before a line of it runs.
        const loaded = new Set([entry.fileName]);
        for (const file of loaded) for (const next of byFile.get(file)?.imports ?? []) loaded.add(next);
        const heavy = [...loaded].find((file) => byFile.get(file)?.moduleIds.some((id) => HEAVY.test(id)));
        if (heavy) {
          problems.push(`${surface} loads ${heavy}: ${trail(module) ?? "by way of a chunk it shares, not an import of its own"}`);
        }
      }
      if (problems.length > 0) this.error(`Small windows must stay small.\n${problems.join("\n")}`);
    },
  };
}
