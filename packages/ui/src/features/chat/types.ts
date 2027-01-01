import type { ChatBoosts, ModelSpeed } from "@/features/agent-choices";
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
  description?: string;
  /** The JSON type it takes; none is text. */
  type?: string;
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

export type ChatApprovalPlan = {
  text: string;
  filePath?: string;
};

export type ChatApprovalForm = {
  fields: ChatFormField[];
  url?: string;
};

export type ChatApproval = {
  id: string;
  /** The timeline item it is about, where it is about one. */
  itemId?: string;
  toolName?: string;
  title?: string;
  reason?: string;
  input?: unknown;
  canAlwaysAllow?: boolean;
  readOnly?: boolean;
  questions?: ChatQuestion[];
  plan?: ChatApprovalPlan;
  form?: ChatApprovalForm;
  /** Values the user knows by name that it would change. */
  changes?: ChatApprovalChange[];
  /** What an edit changes, where the agent says so beside its input. */
  diff?: string;
  /** Fields of the input that change nothing about what runs. */
  harmless?: string[];
  /** Fields of the input the app has no name for. */
  unknown?: string[];
  /** What in it can't be seen, or reads as something else. */
  odd?: OddText[];
  /** Where the session works, and the user's own folder: what paths are told from. */
  folder?: string;
  home?: string;
};

/** One named value, as it is and as it would be; `text` is free text, shown as a block. */
export type ChatApprovalChange = { name: string; from: string; to: string; text?: boolean };

/** A character to draw as its label, or without one a look-alike to point out; `note` says what it is. */
export type OddText = { text: string; label?: string; note: string };

/** The user's answer to an approval; mirrors chat.ApprovalResponse in Go. */
export type ChatApprovalResponse = {
  decision: "allow" | "allow-always" | "deny" | "submit" | "answer";
  answers?: Record<string, string>;
  values?: Record<string, unknown>;
  plan?: string;
  message?: string;
};

/** One way out of a failure, offered as a button under it. */
export type ChatFix = {
  kind: "sign-in" | "reconnect" | "authenticate" | "logs" | "run" | "install" | "open" | "retry" | string;
  server?: string;
  label?: string;
  command?: string;
  url?: string;
};

/** What a background task has spent so far. */
export type ChatTaskUsage = { tokens: number; toolUses: number; durationMs: number };

export type ChatBackgroundTask = {
  id: string;
  kind: string;
  description: string;
  agentType?: string;
  usage?: ChatTaskUsage;
  /** When it began, unix ms. */
  startedAt?: number;
};

/** What a background task has done so far: a sub-agent's own timeline, or a command's output. */
export type ChatTaskLog = {
  kind: "agent" | "command" | "unavailable" | string;
  items?: ChatItem[] | null;
  model?: string;
  agentType?: string;
  usage?: ChatTaskUsage | null;
  output?: string;
  truncated?: boolean;
};

export type ChatQueuedMessage = {
  id: string;
  text: string;
  imageCount?: number;
  /** The texts it was grouped from: they go together, as one prompt. */
  parts?: string[] | null;
};

export type ChatItem = {
  kind:
    | "user"
    | "assistant"
    | "thinking"
    | "tool"
    | "task"
    | "report"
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
  /** User and assistant items: when it was said, epoch ms. Absent where the agent's record doesn't say. */
  at?: number;
  /** Tool calls: the user said no, so it neither ran nor failed. */
  declined?: boolean;
  /**
   * User items: a thumbnail per attached image that has one, and the path of
   * each one's full-size copy. Tool calls: the pictures the tool handed back.
   */
  thumbnails?: string[];
  images?: string[];
  durationMs?: number;
  steps?: ChatPlanStep[];
  actions?: ChatRecoveryAction[];
  fields?: ChatFormField[];
  streaming?: boolean;
  answers?: Record<string, string>;
  /** Tool calls: the raw input and, for edits, a unified diff. */
  input?: unknown;
  diff?: string;
  /** The sub-agent a tool call ran under (or, on the delegating call, started). */
  agentId?: string;
  /** Notices: "info" | "warning" | "error". */
  tone?: string;
  fixes?: ChatFix[];
  /** Task items: a background task that ended, and what it spent. */
  taskId?: string;
  taskKind?: string;
  usage?: ChatTaskUsage | null;
  /** Calls that delegate to a sub-agent: its own status lines, newest last. */
  progress?: string[] | null;
  /** User items: the agent's own message id, for rewind and fork. */
  uuid?: string;
  /** User items sent into a running turn; pending until the agent's next step takes them in. */
  steered?: boolean;
  pending?: boolean;
  /** User items the current agent can't go back to (another agent held that part, or only a summary is left). */
  earlier?: boolean;
  /** Notices: the divider where the chat moved to another agent. */
  handoff?: {
    agentId: string;
    agentName: string;
    model?: string;
    /** Who it was handed over by, where that is known. */
    fromId?: string;
    fromName?: string;
    fromModel?: string;
  };
  /** Notices: the divider where the agent summarised everything above it. */
  summarised?: boolean;
  /** Notices: the usage limit that stopped the turn (resetsAt in epoch ms). */
  limit?: { resetsAt: number; autoContinue: boolean };
};

export type ChatState = {
  sessionId: string;
  /** Orders snapshots: a higher one is newer. */
  seq?: number;
  items: ChatItem[];
  working: boolean;
  permissionMode?: string;
  model?: string;
  effort?: string;
  /** What the user turned on, whether or not the model has it. */
  boosts?: ChatBoosts;
  /**
   * Another agent, picked to answer the next message: the mode, model, effort
   * and boosts here are then that one's.
   */
  nextAgent?: string;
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
  canUndoRewind?: boolean;
  /** A message sent mid-turn joins that turn rather than waiting for it to end. */
  steers?: boolean;
  /** Which settings the agent applies to a turn under way. Absent until it runs. */
  midTurn?: ChatMidTurnChanges;
  /** When the turn under way began, and what came last with when (epoch ms): what the clocks count from. */
  turnStartedAt?: number;
  newest?: { id: string; at: number };
};

export type ChatMidTurnChanges = { permissionMode: boolean; model: boolean; effort: boolean };

export type ChatEvent = {
  type:
    | "state"
    /** State without its items: everything but the timeline. */
    | "meta"
    | "item"
    | "working"
    | "error"
    | "cleared"
    | "side-state"
    | "side-item"
    | "side-working"
    | "side-error"
    | "side-cleared";
  sessionId: string;
  seq?: number;
  state?: ChatState;
  item?: ChatItem;
  working?: boolean;
  turnStartedAt?: number;
  error?: string;
};

export type SessionManagerInfo = {
  kind: "bot" | "orchestrator";
  ownerSessionId?: string;
  ownerName: string;
  readOnly: boolean;
};

export type ChatModelOption = {
  id: string;
  label: string;
  description?: string;
  efforts?: string[];
  /** What it runs at with no effort chosen, once that is known. */
  defaultEffort?: string;
  /** Faster ways it can answer, beside its standard speed. */
  speeds?: ModelSpeed[];
  ultracode?: boolean;
  /** It can't run in the auto mode, though its agent has one. */
  noAuto?: boolean;
};

export type ChatProviderModels = {
  adapterId: string;
  name: string;
  installed: boolean;
  available: boolean;
  supportsChat: boolean;
  supportsFork?: boolean;
  models: ChatModelOption[];
};

export type ChatModelsSnap = {
  sessionId: string;
  adapterId: string;
  currentModel?: string;
  currentEffort?: string;
  supportsFork?: boolean;
  models: ChatModelOption[];
  providers: ChatProviderModels[];
};

/** What is taking up the conversation's space, largest part first. */
export type ChatContextBreakdown = {
  used: number;
  max: number;
  model?: string;
  rows: { label: string; tokens: number; kind: "used" | "reserved" | "free" | "deferred" | string }[];
  /** What the bigger parts are made of, item by item. Absent when the agent doesn't say. */
  details?: { label: string; items: { name: string; tokens: number }[] | null }[] | null;
  /** When the agent summarises on its own. Absent when that can't be changed. */
  autoCompact?: ChatAutoCompact | null;
};

export type ChatAutoCompact = {
  /** The size picked for this chat; absent leaves it to the agent. */
  window?: number;
  /** The size the agent picks by itself, once it has said. */
  auto?: number;
  /** How many tokens in it happens, once that is known. */
  at?: number;
};

/** An attachment as it goes to the agent: an image, or a PDF. */
export type ChatImage = { mediaType: string; data: string };

/** A user message handed back to the composer (edited from the queue, or taken back). */
export type ChatTakenMessage = { text: string; images: ChatImage[] | null };
