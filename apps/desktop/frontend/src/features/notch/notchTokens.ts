import type { MotionLevel } from "@/store/defaults";
import type { NotchActivity, NotchActionTone, NotchAlertAction, NotchAlertKind } from "./types";

/**
 * The island is always bezel black, whatever the theme, so it reads as part
 * of the hardware notch. Its accents are fixed for the same reason.
 */
export const NOTCH_COLORS = {
  waiting: "#f59e0b",
  waitingText: "#fbbf24",
  running: "#60a5fa",
  runningText: "#93c5fd",
  done: "#34d399",
  error: "#f87171",
  bot: "#a78bfa",
} as const;

/** The smallest notch the overlay lays out around. */
export const NOTCH_MIN_WIDTH = 150;
export const NOTCH_MIN_HEIGHT = 30;
export const NOTCH_FALLBACK_WIDTH = 186;
export const NOTCH_FALLBACK_HEIGHT = 34;

export const NOTCH_ALERT_WIDTH = 392;
export const NOTCH_HUB_WIDTH = 412;
/** The compact island's ears either side of the notch, together. */
export const NOTCH_COMPACT_EARS = 116;

/** Spring tuned for the island growing out of the notch: quick start, soft settle. */
export const notchMorphTransition = (motion: MotionLevel) => {
  if (motion === "off") return { duration: 0 };
  if (motion === "reduced") return { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const };
  return { type: "spring" as const, stiffness: 320, damping: 32, mass: 0.72 };
};

export const notchContentTransition = (motion: MotionLevel) => {
  if (motion === "off") return { duration: 0 };
  return { duration: motion === "reduced" ? 0.1 : 0.18, ease: [0.22, 1, 0.36, 1] as const };
};

export const alertAccent = (kind: NotchAlertKind): string => {
  switch (kind) {
    case "approval":
    case "input":
      return NOTCH_COLORS.waiting;
    case "done":
      return NOTCH_COLORS.done;
    case "error":
      return NOTCH_COLORS.error;
    default:
      return NOTCH_COLORS.running;
  }
};

export const hasActiveActivity = (a: NotchActivity): boolean =>
  a.input.length > 0 || a.done.length > 0 || a.running.length > 0;

export const summarizeActivity = (a: NotchActivity, alertsOnly: boolean): string => {
  const parts: string[] = [];
  if (a.input.length > 0) parts.push(`${a.input.length} needs you`);
  if (!alertsOnly) {
    if (a.running.length > 0) parts.push(`${a.running.length} running`);
    if (a.done.length > 0) parts.push(`${a.done.length} done`);
  }
  return parts.join(" · ") || "All quiet";
};

const ACTION_ORDER: Record<NotchActionTone, number> = { neutral: 0, danger: 1, primary: 2 };

/** macOS order: the primary action on the far right. */
export const orderActions = (actions: NotchAlertAction[]): NotchAlertAction[] =>
  [...actions].sort((x, y) => ACTION_ORDER[x.tone] - ACTION_ORDER[y.tone]);

export const ACTION_TONE_CLASS: Record<NotchActionTone, string> = {
  primary: "bg-[#34d399] font-medium text-black hover:bg-[#4ade80]",
  danger: "border border-[#f87171]/25 bg-[#f87171]/18 text-[#fca5a5] hover:bg-[#f87171]/30",
  neutral: "bg-white/10 text-white/85 hover:bg-white/18",
};

/** The colour of the most urgent session, for the compact island's dot. */
export const urgencyColor = (a: NotchActivity, alertsOnly: boolean): string | undefined => {
  if (a.input.length > 0) return a.input[0]?.color;
  if (alertsOnly) return undefined;
  return a.done[0]?.color ?? a.running[0]?.color;
};

/** Notch size with floors, so a missing reading still lays out. */
export const notchSize = (display: { notchWidth: number; notchHeight: number } | undefined) => ({
  width: Math.max(NOTCH_MIN_WIDTH, display?.notchWidth || NOTCH_FALLBACK_WIDTH),
  height: Math.max(NOTCH_MIN_HEIGHT, display?.notchHeight || NOTCH_FALLBACK_HEIGHT),
});
