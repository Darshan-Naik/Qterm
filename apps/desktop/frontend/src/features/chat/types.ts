export type ChatPlanStep = {
  id: string;
  content: string;
  status?: string;
};

export type ChatRecoveryAction = {
  id: string;
  label: string;
};

export type ChatFormField = {
  id: string;
  label: string;
  value?: string;
  options?: string[];
  required?: boolean;
};

export type ChatCommand = {
  name: string;
  description?: string;
  argumentHint?: string;
};

export type ChatQuestionOption = {
  label: string;
};

export type ChatQuestion = {
  question: string;
  options: ChatQuestionOption[];
  multiSelect?: boolean;
};

export type ChatApproval = {
  id: string;
  toolName?: string;
  title?: string;
  input?: unknown;
  canAlwaysAllow?: boolean;
  readOnly?: boolean;
  questions?: ChatQuestion[];
};

export type ChatItem = {
  kind:
    | "user"
    | "assistant"
    | "thinking"
    | "tool"
    | "plan"
    | "permission"
    | "notice"
    | "error"
    | "shell"
    | "mermaid"
    | "recovery"
    | "form"
    | "nextstep";
  id: string;
  text?: string;
  name?: string;
  summary?: string;
  status?: string;
  result?: string;
  language?: string;
  code?: string;
  imageCount?: number;
  durationMs?: number;
  steps?: ChatPlanStep[];
  actions?: ChatRecoveryAction[];
  fields?: ChatFormField[];
  streaming?: boolean;
};

export type ChatState = {
  sessionId: string;
  items: ChatItem[];
  working: boolean;
  permissionMode?: string;
  model?: string;
  effort?: string;
  suggestion?: string;
  error?: string;
  canRetry?: boolean;
  activity?: string;
  contextUsed?: number;
  contextMax?: number;
  nextStep?: string;
};

export type ChatEvent = {
  type:
    | "state"
    | "item"
    | "working"
    | "error"
    | "cleared"
    | "side-item"
    | "side-working"
    | "side-error";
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
  description?: string;
  efforts?: string[];
};

export type ChatProviderModels = {
  adapterId: string;
  name: string;
  installed: boolean;
  available: boolean;
  supportsChat: boolean;
  models: ChatModelOption[];
};

export type ChatModelsSnap = {
  sessionId: string;
  adapterId: string;
  currentModel?: string;
  currentEffort?: string;
  models: ChatModelOption[];
  providers: ChatProviderModels[];
};
