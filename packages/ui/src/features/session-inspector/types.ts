export type InspectorSectionId =
  | "environment"
  | "context"
  | "usage"
  | "changes"
  | "connectors"
  | "bot-soul"
  | "bot-files"
  | "bot-jobs"
  | "bot-schedules"
  | "bot-memory";

/** What git says of the folder a session works in. */
export type SessionGit = { isRepo?: boolean; branch?: string; dirty?: boolean; ahead?: number; behind?: number };

export type McpLiveStatus = "connected" | "needs-auth" | "failed" | "unknown";

export type McpServerKind = "connector" | "plugin" | "server";

export type McpServerStatus = {
  name: string;
  agentName?: string;
  kind: McpServerKind;
  plugin?: string;
  target: string;
  status: McpLiveStatus;
  detail?: string;
  authCommand?: string;
  authUrl?: string;
};

export type McpStatusResult = {
  supported: boolean;
  servers: McpServerStatus[];
  checkedAt: number | null;
  error?: string;
  /** The agent keeps a log of each server's connection. */
  hasLogs?: boolean;
};

export type McpServerLogResult = {
  folder?: string;
  lines: Array<{ at?: number; text: string; error?: boolean }> | null;
};

export type ChatMcpServer = {
  name: string;
  label?: string;
  status: McpLiveStatus;
  detail?: string;
  pending?: boolean;
  disabled?: boolean;
  canToggle?: boolean;
  hasTools?: boolean;
  hasLogs?: boolean;
};

export type ChatMcpReconnectResult = {
  ok: boolean;
  error?: string;
  servers: ChatMcpServer[] | null;
};

/** What the agent may do with a server's tool in the project; "" when no rule names it. */
export type McpToolPermission = "allow" | "ask" | "blocked" | "";

export type ChatMcpTool = {
  name: string;
  description?: string;
  permission?: McpToolPermission;
};
