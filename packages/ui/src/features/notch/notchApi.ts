import {
  DismissNotchAlert,
  GetNotchSnapshot,
  NewSessionFromNotch,
  OpenFromNotch,
  OpenNotchAlert,
  ReplyFromNotch,
  ReportNotchSize,
  RunNotchAction,
  SetNotchReply,
} from "../../../wailsjs/go/main/App";
import type { NotchSnapshot, ReplyState } from "./types";

/** Nothing here is worth a message in the notch: a lost call only means the page is closing. */
const quiet = (call: Promise<unknown>) => void call.catch(() => undefined);

/** Everything the notch's page asks of Go. */
export const notchApi = {
  snapshot: (displayId: number) => GetNotchSnapshot(displayId) as Promise<NotchSnapshot | null>,
  reportSize: (displayId: number, w: number, h: number) => quiet(ReportNotchSize(displayId, { w, h })),
  setReply: (displayId: number, state: ReplyState) =>
    SetNotchReply(displayId, state as Parameters<typeof SetNotchReply>[1]).catch(() => undefined),
  dismiss: (alertId: string) => quiet(DismissNotchAlert(alertId)),
  open: (alertId: string) => quiet(OpenNotchAlert(alertId)),
  act: (alertId: string, actionId: string) => quiet(RunNotchAction(alertId, actionId)),
  reply: (alertId: string, text: string) => quiet(ReplyFromNotch(alertId, text)),
  /** Brings Qterm forward, on a session when given one. */
  openSession: (sessionId = "") => quiet(OpenFromNotch(sessionId)),
  newSession: () => quiet(NewSessionFromNotch()),
};
