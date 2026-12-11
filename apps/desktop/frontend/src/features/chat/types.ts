export type ChatPlanStep = {
  id: string;
  content: string;
  status?: string;
};

export type ChatItem = {
  kind: "user" | "assistant" | "thinking" | "tool" | "plan" | "permission" | "notice" | "error";
  id: string;
  text?: string;
  name?: string;
  summary?: string;
  status?: string;
  result?: string;
  imageCount?: number;
  durationMs?: number;
  steps?: ChatPlanStep[];
  streaming?: boolean;
};

export type ChatState = {
  sessionId: string;
  items: ChatItem[];
  working: boolean;
  permissionMode?: string;
  model?: string;
  suggestion?: string;
  error?: string;
  canRetry?: boolean;
  activity?: string;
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

export type ChatModeOption = {
  id: string;
  label: string;
  hint?: string;
};

export type ChatModelOption = {
  id: string;
  label: string;
};
