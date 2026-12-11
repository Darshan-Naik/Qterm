export type BotOverlaySnapshot = {
  id: string;
  name: string;
  purpose?: string;
  color: string;
  sessionId: string;
  showBubble: boolean;
  mood?: string;
  bubbleX: number;
  bubbleY: number;
  liveJobs: number;
  needsYou: boolean;
};
