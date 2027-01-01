import type { Terminal } from "@xterm/xterm";
import type { WebglAddon } from "@xterm/addon-webgl";
import { markShown } from "./gpuOrder";

// xterm draws with DOM nodes unless told otherwise: a span per run of cells,
// rebuilt as output scrolls, which is where a busy agent's output goes slow.
// Its WebGL renderer draws the same grid on one canvas.
//
// A page only gets so many WebGL contexts, and every warm terminal holding
// one would run out fast. So only terminals that have been on screen hold
// one, and only the most recent few. One past the cap still receives its
// output; it just draws with DOM nodes until it is looked at again.
const MAX_GPU_TERMINALS = 8;

let order: string[] = [];
const addons = new Map<string, WebglAddon>();
let unavailable = false;

/** Call when a terminal comes on screen (after it has been opened). */
export async function acquireGpuRenderer(sessionId: string, term: Terminal): Promise<void> {
  if (unavailable) return;
  const next = markShown(order, sessionId, MAX_GPU_TERMINALS);
  order = next.order;
  for (const id of next.evicted) dropAddon(id);
  if (addons.has(sessionId)) return;
  const mod = await import("@xterm/addon-webgl").catch(() => null);
  if (!mod) return;
  // Closed, evicted or given one by another call while the module loaded.
  if (!order.includes(sessionId) || addons.has(sessionId) || !term.element) return;
  try {
    const addon = new mod.WebglAddon();
    // The GPU can take a context back at any time (sleep, driver reset). The
    // DOM renderer needs nothing from it.
    addon.onContextLoss(() => releaseGpuRenderer(sessionId));
    term.loadAddon(addon);
    addons.set(sessionId, addon);
  } catch {
    // No WebGL2 here: the DOM renderer it already has is the fallback, and
    // asking again for every terminal would only fail again.
    unavailable = addons.size === 0;
    order = order.filter((id) => id !== sessionId);
  }
}

export function releaseGpuRenderer(sessionId: string): void {
  order = order.filter((id) => id !== sessionId);
  dropAddon(sessionId);
}

function dropAddon(sessionId: string) {
  const addon = addons.get(sessionId);
  if (!addon) return;
  addons.delete(sessionId);
  try {
    // Puts xterm back on its DOM renderer.
    addon.dispose();
  } catch {
    // context already gone
  }
}
