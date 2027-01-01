import type { ExtensionBotFace } from "./types";

// A bot at rest is asleep. Faces name that state either way.
const ALSO: Record<string, string> = { idle: "sleeping", sleeping: "idle" };

/** The face's image for a pose or mood, or its resting one when it has none for it. */
export function faceFile(face: Pick<ExtensionBotFace, "image" | "states">, state?: string): string {
  if (!state) return face.image;
  return face.states?.[state] ?? face.states?.[ALSO[state] ?? ""] ?? face.image;
}
