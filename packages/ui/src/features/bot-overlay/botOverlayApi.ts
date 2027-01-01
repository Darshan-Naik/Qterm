import { Call as $Call } from "@/engine/runtime";
import type { BotOverlaySnapshot } from "./types";

/** Overlay IPC via Wails v3 service FQN (`main.App.<Method>`). */
const app = (method: string) => `main.App.${method}`;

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

/** Turns every bot's floating face on or off; answers with where it now stands. */
export function ToggleBotBubbles(): Promise<boolean> {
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

export type BotOverlayMenuState = {
  botId: string;
  botName: string;
};

export function OpenBotBubbleMenu(botID: string): Promise<void> {
  return $Call.ByName(app("OpenBotBubbleMenu"), botID);
}

export function GetBotBubbleMenu(): Promise<BotOverlayMenuState | null> {
  return $Call.ByName(app("GetBotBubbleMenu"));
}

export function PickBotBubbleMenu(botID: string, choice: string): Promise<void> {
  return $Call.ByName(app("PickBotBubbleMenu"), botID, choice);
}

export function HideBotBubbleMenu(): Promise<void> {
  return $Call.ByName(app("HideBotBubbleMenu"));
}

export function PutAwayBotBubble(botID: string, putAway: boolean): Promise<void> {
  return $Call.ByName(app("PutAwayBotBubble"), botID, putAway);
}

export function ShowBotBubbleNow(botID: string): Promise<void> {
  return $Call.ByName(app("ShowBotBubbleNow"), botID);
}

export function ListPutAwayBots(): Promise<string[]> {
  return $Call.ByName(app("ListPutAwayBots"));
}

export function StartBotChatResize(botID: string, corner: "left" | "right"): Promise<boolean> {
  return $Call.ByName(app("StartBotChatResize"), botID, corner);
}

export function EndBotChatResize(): Promise<void> {
  return $Call.ByName(app("EndBotChatResize"));
}

export function ListBotPicker(): Promise<BotOverlaySnapshot[]> {
  return $Call.ByName(app("ListBotPicker"));
}

export function HideBotPicker(): Promise<void> {
  return $Call.ByName(app("HideBotPicker"));
}

export function PickBot(botID: string): Promise<void> {
  return $Call.ByName(app("PickBot"), botID);
}

/** From a bot's chat to the list of them all. */
export function BackToBotPicker(botID: string): Promise<void> {
  return $Call.ByName(app("BackToBotPicker"), botID);
}

/** On to the app's window, where bots are made. */
export function NewBotFromPicker(): Promise<void> {
  return $Call.ByName(app("NewBotFromPicker"));
}
