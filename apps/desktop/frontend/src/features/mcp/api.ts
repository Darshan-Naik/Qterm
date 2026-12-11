/**
 * MCP App bindings. Prefer wailsjs imports once Go App methods are generated;
 * until then call through the same window.go path App.js uses.
 */
import type {
  InstallMcpExtensionResult,
  McpScope,
  SearchMcpDirectoryResult,
} from "./types";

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

export function SearchMcpDirectory(query: string): Promise<SearchMcpDirectoryResult> {
  return call<SearchMcpDirectoryResult>("SearchMcpDirectory", query);
}

export function InstallMcpExtension(): Promise<InstallMcpExtensionResult> {
  return call<InstallMcpExtensionResult>("InstallMcpExtension");
}

export function SaveMcpServer(
  cliID: string,
  name: string,
  scope: McpScope | string,
  configJSON: string,
  previousJSON: string,
  projectPath: string,
): Promise<void> {
  return call<void>("SaveMcpServer", cliID, name, scope, configJSON, previousJSON, projectPath);
}

export function RemoveMcpServer(
  cliID: string,
  name: string,
  scope: McpScope | string,
  projectPath: string,
): Promise<void> {
  return call<void>("RemoveMcpServer", cliID, name, scope, projectPath);
}

export {
  McpStatus,
  ChatMcpServers,
  ChatMcpReconnect,
} from "@/features/session-inspector/api";
