import type { AnimateState } from "@/store/types";

/**
 * What a bot's face is doing. Work is calm, looking around, with something on
 * for the tool in hand; only what the user has to deal with jumps:
 *   idle       asleep, and still once it has nodded off
 *   thinking   mid-turn, nothing more specific
 *   searching  a lookup: glasses on
 *   command    a shell command: shades
 *   using      some other tool: headphones
 *   working    workers out on jobs
 *   needs-you  straight jumps
 *   error      its turn failed: big bouncy jumps with a double spin
 */
export type BotPose =
  | "idle"
  | "thinking"
  | "searching"
  | "command"
  | "using"
  | "working"
  | "needs-you"
  | "error";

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
 * One pose from what the bot's own chat is doing and what it has going. What the
 * user has to deal with outranks everything else.
 */
export function botPose({
  session,
  failed,
  live,
  needsYou,
}: {
  session?: AnimateState;
  /** Its last turn ended in an error. */
  failed?: boolean;
  live: number;
  needsYou: number;
}): BotPose {
  const busy = session ? SESSION_POSE[session] : undefined;
  if (failed && !busy) return "error";
  if (needsYou > 0 || session === "action_required") return "needs-you";
  return busy ?? (live > 0 ? "working" : "idle");
}

/** Whether a pose is one the user has to deal with. */
export const poseNeedsUser = (pose: BotPose): boolean => pose === "needs-you" || pose === "error";

/** What it is up to, in a few words, for a tooltip or a row's tail. */
export function botPoseLabel(pose: BotPose, { live, needsYou }: { live: number; needsYou: number }): string {
  if (pose === "error") return "Stopped on an error";
  if (pose === "needs-you") return needsYou > 0 ? `${needsYou} ${needsYou === 1 ? "job needs" : "jobs need"} you` : "Waiting on you";
  if (pose === "idle") return "Idle";
  return live > 0 ? `Working · ${live} ${live === 1 ? "job" : "jobs"}` : "Working";
}
