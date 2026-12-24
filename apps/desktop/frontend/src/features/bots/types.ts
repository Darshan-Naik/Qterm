/** A bot as the lists read it. */
export type BotRowData = {
  id: string;
  name: string;
  purpose?: string;
  soul?: string;
  adapterId?: string;
  sessionId: string;
  color?: string;
  icon?: string;
  lastPromptAt?: number;
  showBubble?: boolean | null;
  expression?: { mood?: string; until?: number } | null;
};
