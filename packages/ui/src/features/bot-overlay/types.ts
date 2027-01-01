export type BotOverlayNote = {
  /** Changes when the note does, so a dismissed note stays dismissed. */
  key: string;
  kind: "needs-you" | string;
  title: string;
  text: string;
  /** Where the note sits relative to the face. */
  side: "left" | "right" | string;
};

export type BotOverlayChatAnchor = {
  /** Card edge facing the bot bubble. */
  side: "left" | "right";
  /** Vertical center of the pointer arrow in window px. */
  arrowY: number;
};

export type BotOverlaySnapshot = {
  id: string;
  name: string;
  purpose?: string;
  color: string;
  sessionId: string;
  showBubble: boolean;
  mood?: string;
  moodUntil?: number;
  icon?: string;
  /** How many of its replies haven't been on screen yet. */
  unread?: number;
  /** There are more bots to go to than this one. */
  others?: boolean;
  bubbleX: number;
  bubbleY: number;
  liveJobs: number;
  needsYou: boolean;
  needsYouJobs: number;
  note?: BotOverlayNote | null;
  chatAnchor?: BotOverlayChatAnchor | null;
};
