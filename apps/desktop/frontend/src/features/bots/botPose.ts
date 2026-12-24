import type { AnimateState } from "@/store/types";

/**
 * What a bot's face is doing:
 *   idle       awake and looking around; asleep after a while unasked
 *   thinking   mid-turn, nothing more specific: hopping
 *   searching  a lookup: glasses on
 *   command    a shell command: straight jumps in shades
 *   using      some other tool: quick hops with headphones
 *   working    workers out on jobs: big bouncy jumps
 *   needs-you  hopping with a whirl round its spins
 */
export type BotPose = "idle" | "thinking" | "searching" | "command" | "using" | "working" | "needs-you";

/** A bot nobody has asked anything for this long is shown asleep. */
export const BOT_SLEEPS_AFTER_MS = 4 * 60 * 60 * 1000;

/** The moods a bot can put on itself (bot_express). */
export const BOT_MOODS = [
  "happy",
  "excited",
  "celebrating",
  "proud",
  "grateful",
  "playful",
  "surprised",
  "curious",
  "confused",
  "focused",
  "creative",
  "cool",
  "relaxed",
  "worried",
  "sorry",
  "sad",
  "sleepy",
] as const;
export type BotMood = (typeof BOT_MOODS)[number];

const SESSION_POSE: Partial<Record<AnimateState, BotPose>> = {
  thinking: "thinking",
  connecting: "thinking",
  compacting: "thinking",
  searching: "searching",
  running: "command",
  tool_use: "using",
  editing: "using",
  background: "working",
};

/**
 * One pose from what the bot's own session is doing and its jobs.
 * A question waiting on the user outranks everything else.
 */
export function deriveBotPose({
  session,
  liveJobs,
  needsYou,
}: {
  session?: AnimateState;
  liveJobs: number;
  needsYou: boolean;
}): BotPose {
  if (needsYou || session === "action_required") return "needs-you";
  const busy = session ? SESSION_POSE[session] : undefined;
  if (busy) return busy;
  return liveJobs > 0 ? "working" : "idle";
}

/** A status colour for the face's ring when its state needs attention. */
export function botPoseTone(pose: BotPose): string | null {
  return pose === "needs-you" ? "var(--color-status-waiting)" : null;
}
