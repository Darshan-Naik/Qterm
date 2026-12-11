export type ChatItem = {
  kind: "user" | "assistant" | "thinking" | "tool" | "notice" | "error";
  id: string;
  text?: string;
  name?: string;
  summary?: string;
  status?: string;
  result?: string;
  imageCount?: number;
  durationMs?: number;
};

export type ChatState = {
  sessionId: string;
  items: ChatItem[];
  working: boolean;
  permissionMode?: string;
  model?: string;
  suggestion?: string;
  error?: string;
};

export type ChatEvent = {
  type: "state" | "item" | "working" | "error" | "cleared";
  sessionId: string;
  state?: ChatState;
  item?: ChatItem;
  working?: boolean;
  error?: string;
};

export type SessionManagerInfo = {
  kind: "bot" | "team";
  ownerSessionId?: string;
  ownerName: string;
  readOnly: boolean;
};
