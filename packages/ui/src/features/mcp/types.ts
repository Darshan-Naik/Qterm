/** How to start or reach an MCP server. */
export type McpServerType = "stdio" | "http" | "sse";

export type ServerConfig = {
  type: McpServerType;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  /** The user's own OAuth client, for a shared server that doesn't let apps register. */
  clientId?: string;
  clientSecret?: string;
};

/** One server from the public MCP directory. */
export type DirectoryEntry = {
  id: string;
  name: string;
  title: string;
  description: string;
  url?: string;
  config?: ServerConfig | null;
  required?: string[];
};

/** Resolved config from an unpacked .mcpb / .dxt archive. */
export type ExtensionDraft = {
  name: string;
  title: string;
  description: string;
  version?: string;
  location: string;
  config: ServerConfig;
  required?: string[];
};

export type McpScope = "user" | "project" | "local";

export type McpServerPrevious = {
  name: string;
  scope: McpScope;
};

export type SearchMcpDirectoryResult = {
  ok: boolean;
  entries?: DirectoryEntry[];
  error?: string;
};

export type InstallMcpExtensionResult = {
  ok: boolean;
  draft?: ExtensionDraft;
  error?: string;
};

/** Draft shown in the server editor (directory add, mcpb install, or manual). */
export type McpServerDraft = {
  name: string;
  title?: string;
  description?: string;
  scope: McpScope;
  config: ServerConfig;
  required?: string[];
  previous?: McpServerPrevious;
};

export type {
  ChatMcpServer,
  ChatMcpReconnectResult,
  McpLiveStatus,
  McpServerKind,
  McpServerStatus,
  McpStatusResult,
} from "@/features/session-inspector/types";
