export type BotOverlayNote = {
  /** Changes when the note does, so a dismissed note stays dismissed. */
  key: string;
  kind: "needs-you" | string;
  title: string;
  text: string;
  /** Where the note sits relative to the face. */
  side: "left" | "right" | string;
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
  lastPromptAt?: number;
  bubbleX: number;
  bubbleY: number;
  liveJobs: number;
  needsYou: boolean;
  needsYouJobs: number;
  note?: BotOverlayNote | null;
};
