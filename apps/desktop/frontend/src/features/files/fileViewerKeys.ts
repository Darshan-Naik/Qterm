type Keys = Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">;

export const isSaveKey = (e: Keys): boolean =>
  (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s";

/** ⇧⌘V: from the text to how it looks, and back. */
export const isPreviewKey = (e: Keys): boolean => e.metaKey && e.shiftKey && !e.altKey && !e.ctrlKey && e.code === "KeyV";

/**
 * Whether a save asked for anywhere in the window is for this file: from
 * within it, or with it in front and nothing else being typed in. A prompt box
 * has a ⌘S of its own.
 */
export const savesFile = (at: { inViewer: boolean; isFront: boolean; typingElsewhere: boolean }): boolean =>
  at.inViewer || (at.isFront && !at.typingElsewhere);
