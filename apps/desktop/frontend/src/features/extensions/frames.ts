import { EventsOn } from "../../../wailsjs/runtime/runtime";

/**
 * The extension pages open in this window. A page is a sandboxed frame, so
 * news reaches it by postMessage; this is the one place that knows which
 * frames exist, with a single Wails listener for all of them.
 */
export type FramePort = {
  extensionId: string;
  post: (message: Record<string, unknown>) => void;
};

const frames = new Set<FramePort>();
let bound = false;

type PageEvent = { extensionIds?: string[]; name?: string; payload?: unknown };

function bind() {
  if (bound) return;
  bound = true;
  EventsOn("appext:event", (raw?: PageEvent) => {
    const name = String(raw?.name || "");
    if (!name) return;
    dispatchToFrames(Array.isArray(raw?.extensionIds) ? raw.extensionIds : [], name, raw?.payload);
  });
}

export function addFrame(frame: FramePort): () => void {
  bind();
  frames.add(frame);
  return () => {
    frames.delete(frame);
  };
}

/** `extensionIds` null = every extension's pages. */
export function dispatchToFrames(extensionIds: string[] | null, name: string, payload: unknown) {
  for (const frame of frames) {
    if (extensionIds && !extensionIds.includes(frame.extensionId)) continue;
    frame.post({ type: "event", name, payload });
  }
}
