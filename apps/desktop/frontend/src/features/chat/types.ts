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
  description?: string;
};

export type ChatQuestion = {
  question: string;
  header?: string;
  options: ChatQuestionOption[];
  multiSelect?: boolean;
};

export type ChatApproval = {
  id: string;
  toolName?: string;
  title?: string;
  reason?: string;
  input?: unknown;
  canAlwaysAllow?: boolean;
  readOnly?: boolean;
  questions?: ChatQuestion[];
};

export type ChatBackgroundTask = {
  id: string;
  kind: string;
  description: string;
  agentType?: string;
};

export type ChatQueuedMessage = {
  id: string;
  text: string;
  imageCount?: number;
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
  /** Notices: "info" | "error". */
  tone?: string;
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
  /** Pending approvals live in the snapshot so a remounted panel shows them. */
  approvals?: ChatApproval[];
  backgroundTasks?: ChatBackgroundTask[];
  queued?: ChatQueuedMessage[];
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
