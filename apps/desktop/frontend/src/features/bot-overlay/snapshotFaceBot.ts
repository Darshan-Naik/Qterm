import type { BotFaceBot } from "@/features/bots/BotFace";
import type { BotOverlaySnapshot } from "./types";

/** The face fields of an overlay snapshot. */
export function snapshotFaceBot(snap: BotOverlaySnapshot | null | undefined): BotFaceBot {
  return {
    name: snap?.name || "Bot",
    icon: snap?.icon,
    color: snap?.color,
    lastPromptAt: snap?.lastPromptAt,
    expression: snap?.mood ? { mood: snap.mood, until: snap.moodUntil } : null,
  };
}
