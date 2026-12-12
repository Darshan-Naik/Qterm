export type InspectorSectionId =
  | "environment"
  | "context"
  | "usage"
  | "changes"
  | "connectors";

export const DEFAULT_INSPECTOR_SECTIONS: InspectorSectionId[] = [
  "environment",
  "context",
  "usage",
  "changes",
  "connectors",
];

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
};

export type ChatMcpServer = {
  name: string;
  label?: string;
  status: McpLiveStatus;
  detail?: string;
  pending?: boolean;
  disabled?: boolean;
};

export type ChatMcpReconnectResult = {
  ok: boolean;
  error?: string;
  servers: ChatMcpServer[] | null;
};
