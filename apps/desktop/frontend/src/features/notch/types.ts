import type { ChatApproval } from "@/features/chat/types";
import type { NotchMode } from "@/store/defaults";

/** What Go sends a notch's page (internal/notch), as plain unions. */
export type AlertKind = "approval" | "input" | "done" | "info" | "error";
export type ActionTone = "primary" | "danger" | "neutral";
export type ReplyState = "closed" | "held" | "typing";

export type NotchRow = { sessionId: string; name: string; project?: string; color?: string };
export type NotchActivity = { waiting: NotchRow[]; running: NotchRow[]; done: NotchRow[] };
export type NotchBot = {
  id: string;
  sessionId: string;
  name: string;
  color?: string;
  running: number;
  waiting: number;
};
export type NotchAction = { id: string; label: string; tone: ActionTone };
export type NotchReplyTo = { projectId: string; adapterId: string; folder: string; draft?: string };
export type NotchAlert = {
  id: string;
  kind: AlertKind;
  title: string;
  body?: string;
  project?: string;
  color?: string;
  sessionId?: string;
  actions: NotchAction[];
  /** What an approval is about, drawn whole. */
  request?: ChatApproval | null;
  reply?: NotchReplyTo | null;
  createdAt: number;
  /** How long it stays by itself. 0 stays until dealt with. */
  durationMs: number;
};
/** The camera housing the island is drawn around. */
export type Housing = { width: number; height: number };
export type NotchSnapshot = {
  housing: Housing;
  mode: NotchMode;
  expanded: boolean;
  alert?: NotchAlert | null;
  held: boolean;
  pending: NotchAlert[];
  activity: NotchActivity;
  bots: NotchBot[];
};
