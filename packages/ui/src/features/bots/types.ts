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
  /** How many of its latest replies haven't been on screen yet. */
  unread?: number;
  showBubble?: boolean | null;
  expression?: { mood?: string; until?: number } | null;
};
