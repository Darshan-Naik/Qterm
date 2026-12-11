import type { ChatMcpReconnectResult, ChatMcpServer, McpStatusResult } from "./types";

type GoFn = (...args: never[]) => Promise<unknown>;

function goApp(): Record<string, GoFn | undefined> {
  const w = window as unknown as { go?: { main?: { App?: Record<string, GoFn> } } };
  return w.go?.main?.App ?? {};
}

async function call<T>(name: string, ...args: unknown[]): Promise<T> {
  const fn = goApp()[name];
  if (typeof fn !== "function") {
    throw new Error(`${name} is not available yet`);
  }
  return (fn as (...a: unknown[]) => Promise<T>)(...args);
}

export function McpStatus(projectID: string, adapterID: string, force: boolean): Promise<McpStatusResult> {
  return call<McpStatusResult>("McpStatus", projectID, adapterID, force);
}

export function ChatMcpServers(sessionID: string): Promise<ChatMcpServer[] | null> {
  return call<ChatMcpServer[] | null>("ChatMcpServers", sessionID);
}

export function ChatMcpReconnect(sessionID: string, name: string): Promise<ChatMcpReconnectResult> {
  return call<ChatMcpReconnectResult>("ChatMcpReconnect", sessionID, name);
}

export type ChatContextSnap = {
  used: number;
  max: number;
  model?: string;
};

export function ChatContext(sessionID: string): Promise<ChatContextSnap> {
  return call<ChatContextSnap>("ChatContext", sessionID);
}
