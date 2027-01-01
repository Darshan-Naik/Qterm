import type { TextDocument } from "./textDocument.ts";

// Documents edited in a panel that comes and goes with what is in front: text
// typed in one stays, unsaved and listed, until its panel is back.

const kept = new Map<string, { doc: TextDocument; stop: () => void }>();

export const keptDocument = (key: string): TextDocument | null => kept.get(key)?.doc ?? null;

export function keepDocument(key: string, doc: TextDocument, stop: () => void) {
  kept.set(key, { doc, stop });
}

/** Its panel is back and lists it from here on. */
export function reclaimDocument(key: string) {
  kept.get(key)?.stop();
  kept.delete(key);
}
