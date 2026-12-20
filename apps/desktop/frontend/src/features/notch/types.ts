import type { NotchMode } from "@/store/defaults";

export type NotchAlertKind = "approval" | "input" | "done" | "info" | "error";
export type NotchActionTone = "primary" | "danger" | "neutral";

export type NotchAlertAction = {
  id: string;
  label: string;
  tone: NotchActionTone;
};

export type NotchAlert = {
  id: string;
  tag?: string;
  kind: NotchAlertKind;
  title: string;
  body?: string;
  project?: string;
  color?: string;
  sessionId?: string;
  actions: NotchAlertAction[];
  hasReply: boolean;
  replyPlaceholder?: string;
  createdAt: number;
  /** How long the alert stays; zero stays until answered. */
  durationMs: number;
};

export type NotchActivityRow = {
  sessionId: string;
  name: string;
  project?: string;
  color?: string;
};

export type NotchActivity = {
  input: NotchActivityRow[];
  done: NotchActivityRow[];
  running: NotchActivityRow[];
};

export type NotchBot = {
  id: string;
  sessionId: string;
  name: string;
  color?: string;
  running: number;
  waiting: number;
};

export type NotchDisplay = {
  displayId: number;
  hasNotch: boolean;
  notchWidth: number;
  notchHeight: number;
  menuBarHeight: number;
};

export type NotchSnapshot = {
  display: NotchDisplay;
  mode: Exclude<NotchMode, "off">;
  expanded: boolean;
  /** The alert blooming out of the notch right now. */
  alert: NotchAlert | null;
  /** Unanswered approvals, still reachable in the hub. */
  pendingAlerts: NotchAlert[];
  activity: NotchActivity;
  bots: NotchBot[];
};
