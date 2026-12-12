import { Call as $Call } from "@wailsio/runtime";
import type { BotOverlaySnapshot } from "./types";

/** Overlay IPC via Wails v3 service FQN (`qterm.App.<Method>`). */
const app = (method: string) => `qterm.App.${method}`;

export function GetBotOverlay(botID: string): Promise<BotOverlaySnapshot> {
  return $Call.ByName(app("GetBotOverlay"), botID);
}

export function SetBotShowBubble(botID: string, show: boolean): Promise<void> {
  return $Call.ByName(app("SetBotShowBubble"), botID, show);
}

export function ShowBotBubble(botID: string): Promise<void> {
  return $Call.ByName(app("ShowBotBubble"), botID);
}

export function HideBotBubble(botID: string): Promise<void> {
  return $Call.ByName(app("HideBotBubble"), botID);
}

export function OpenBotOverlayChat(botID: string): Promise<void> {
  return $Call.ByName(app("OpenBotOverlayChat"), botID);
}

export function HideBotOverlayChat(botID: string): Promise<void> {
  return $Call.ByName(app("HideBotOverlayChat"), botID);
}

export function MoveBotBubble(botID: string, x: number, y: number): Promise<void> {
  return $Call.ByName(app("MoveBotBubble"), botID, x, y);
}

export function PlaceBotOverlayChat(botID: string, anchorX: number, anchorY: number): Promise<void> {
  return $Call.ByName(app("PlaceBotOverlayChat"), botID, anchorX, anchorY);
}

export function SaveBotBubblePosition(botID: string, x: number, y: number): Promise<void> {
  return $Call.ByName(app("SaveBotBubblePosition"), botID, x, y);
}

export function SetBotMood(botID: string, mood: string, durationMs: number): Promise<void> {
  return $Call.ByName(app("SetBotMood"), botID, mood, durationMs);
}

export function SyncBotOverlays(): Promise<void> {
  return $Call.ByName(app("SyncBotOverlays"));
}

export function ToggleBotBubbles(): Promise<void> {
  return $Call.ByName(app("ToggleBotBubbles"));
}

export function HideAllBotOverlays(): Promise<void> {
  return $Call.ByName(app("HideAllBotOverlays"));
}

export function BotBubbleVisible(botID: string): Promise<boolean> {
  return $Call.ByName(app("BotBubbleVisible"), botID);
}

export function ShowBotNote(botID: string): Promise<void> {
  return $Call.ByName(app("ShowBotNote"), botID);
}

export function HideBotNote(botID: string): Promise<void> {
  return $Call.ByName(app("HideBotNote"), botID);
}

export function StartBotBubbleDrag(botID: string): Promise<boolean> {
  return $Call.ByName(app("StartBotBubbleDrag"), botID);
}

export function EndBotBubbleDrag(): Promise<boolean> {
  return $Call.ByName(app("EndBotBubbleDrag"));
}

export function ToggleBotOverlayChat(botID: string): Promise<void> {
  return $Call.ByName(app("ToggleBotOverlayChat"), botID);
}
