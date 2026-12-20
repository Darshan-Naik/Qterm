import {
  CollapseNotch,
  DismissNotchAlert,
  GetNotchSettings,
  GetNotchSnapshot,
  NotchNewSession,
  OpenNotchAlert,
  OpenNotchTarget,
  PreviewNotch,
  ReplyNotchAlert,
  ReportNotchBounds,
  RunNotchAlertAction,
  SaveNotchMode,
  SetNotchTyping,
} from "../../../wailsjs/go/main/App";
import { sanitizeNotchMode, type NotchMode } from "@/store/defaults";
import type { NotchSnapshot } from "./types";

/** Go emits one display's snapshot under this name plus its display id. */
export const notchSnapshotEvent = (displayId: number) => `notch:snapshot:${displayId}`;

export const getNotchSnapshot = (displayId: number) =>
  GetNotchSnapshot(displayId).then((s) => (s as NotchSnapshot | null) ?? null);

export const getNotchSettings = () =>
  GetNotchSettings().then((s) => ({ available: Boolean(s?.available), mode: sanitizeNotchMode(s?.mode) }));

export const saveNotchMode = (mode: NotchMode) => SaveNotchMode(mode);

export const reportNotchBounds = (displayId: number, width: number, height: number, topOffset: number) =>
  ReportNotchBounds(displayId, width, height, topOffset);

export const setNotchTyping = (displayId: number, typing: boolean) => SetNotchTyping(displayId, typing);
export const collapseNotch = (displayId: number) => CollapseNotch(displayId);
export const dismissNotchAlert = (alertId: string) => DismissNotchAlert(alertId);
export const runNotchAlertAction = (alertId: string, actionId: string) => RunNotchAlertAction(alertId, actionId);
export const replyNotchAlert = (alertId: string, text: string) => ReplyNotchAlert(alertId, text);
export const openNotchAlert = (alertId: string) => OpenNotchAlert(alertId);
/** Opens a session, or the app when sessionId is empty. */
export const openNotchTarget = (sessionId = "") => OpenNotchTarget(sessionId);
export const notchNewSession = () => NotchNewSession();
export const previewNotch = () => PreviewNotch();
