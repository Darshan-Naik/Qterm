/** What View offers to do with the doodle (DoodleMenu in app_doodles.go). */
export type DoodleMenuState = "none" | "hide" | "show";

type KnownDoodle = { id: string; preview: boolean };

/** Enough to cover every one that could still be listed. */
const HIDDEN_KEPT = 50;

/** The doodle to draw, given the ones the user hid. A preview always shows. */
export function settleDoodle<T extends KnownDoodle>(
  doodle: T | null,
  hidden: readonly string[]
): { visible: T | null; menu: DoodleMenuState } {
  if (!doodle) return { visible: null, menu: "none" };
  if (!doodle.preview && hidden.includes(doodle.id)) return { visible: null, menu: "show" };
  return { visible: doodle, menu: "hide" };
}

/** The hidden ones after hiding `id`, or bringing it back. The oldest are forgotten. */
export function toggleHiddenDoodle(hidden: readonly string[], id: string): string[] {
  if (hidden.includes(id)) return hidden.filter((other) => other !== id);
  return [...hidden, id].slice(-HIDDEN_KEPT);
}

/** How a doodle stands on a chat's box. */
export type DoodlePlace =
  /** The whole scene, in an empty chat and on the New tab. */
  | "full"
  /** A strip the conversation scrolls behind. */
  | "over"
  /** A strip with room of its own, so as not to cover what sits on the box. */
  | "strip";

export function doodlePlace(chat: { started: boolean; boxHasCompany: boolean }): DoodlePlace {
  if (!chat.started) return "full";
  return chat.boxHasCompany ? "strip" : "over";
}
