import * as App from "../../../wailsjs/go/main/App";
import type { ChatMcpReconnectResult, ChatMcpServer, ChatMcpTool, McpStatusResult, McpToolPermission } from "./types";

export async function McpStatus(
  projectID: string,
  adapterID: string,
  force: boolean,
): Promise<McpStatusResult> {
  return (await App.McpStatus(projectID, adapterID, force)) as unknown as McpStatusResult;
}

export async function ChatMcpServers(sessionID: string): Promise<ChatMcpServer[] | null> {
  return (await App.ChatMcpServers(sessionID)) as unknown as ChatMcpServer[] | null;
}

export async function ChatMcpReconnect(
  sessionID: string,
  name: string,
): Promise<ChatMcpReconnectResult> {
  return (await App.ChatMcpReconnect(sessionID, name)) as unknown as ChatMcpReconnectResult;
}

export async function ChatMcpToggle(
  sessionID: string,
  name: string,
  enabled: boolean,
): Promise<ChatMcpReconnectResult> {
  return (await App.ChatMcpToggle(sessionID, name, enabled)) as unknown as ChatMcpReconnectResult;
}

export async function ChatMcpTools(sessionID: string, name: string): Promise<ChatMcpTool[] | null> {
  return (await App.ChatMcpTools(sessionID, name)) as unknown as ChatMcpTool[] | null;
}

export async function ChatMcpSetToolPermission(
  sessionID: string,
  name: string,
  tool: string,
  permission: McpToolPermission,
): Promise<void> {
  await App.ChatMcpSetToolPermission(sessionID, name, tool, permission);
}

export type ChatContextSnap = {
  used: number;
  max: number;
  model?: string;
};

export async function ChatContext(sessionID: string): Promise<ChatContextSnap> {
  return (await App.ChatContext(sessionID)) as unknown as ChatContextSnap;
}
