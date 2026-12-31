import * as App from "../../../wailsjs/go/main/App";
import type {
  InstallMcpExtensionResult,
  McpScope,
  SearchMcpDirectoryResult,
} from "./types";

export async function SearchMcpDirectory(query: string): Promise<SearchMcpDirectoryResult> {
  return (await App.SearchMcpDirectory(query)) as unknown as SearchMcpDirectoryResult;
}

export async function InstallMcpExtension(): Promise<InstallMcpExtensionResult> {
  return (await App.InstallMcpExtension()) as unknown as InstallMcpExtensionResult;
}

export function SaveMcpServer(
  cliID: string,
  name: string,
  scope: McpScope | string,
  configJSON: string,
  previousJSON: string,
  projectPath: string,
): Promise<void> {
  return App.SaveMcpServer(cliID, name, scope, configJSON, previousJSON, projectPath);
}

export function RemoveMcpServer(
  cliID: string,
  name: string,
  scope: McpScope | string,
  projectPath: string,
): Promise<void> {
  return App.RemoveMcpServer(cliID, name, scope, projectPath);
}

export {
  McpStatus,
  ChatMcpServers,
  ChatMcpReconnect,
  ChatMcpToggle,
} from "@/features/session-inspector/api";
