import * as App from "../../../wailsjs/go/main/App";
import type {
  AssetBase,
  CallAppExtensionResult,
  ExtensionInfo,
  ExtensionLogLine,
  InstallAppExtensionResult,
} from "./types";

export async function ListAppExtensions(): Promise<ExtensionInfo[]> {
  const list = await App.ListAppExtensions();
  return ((list as unknown as ExtensionInfo[] | null) ?? []).slice();
}

export function SetAppExtensionEnabled(id: string, enabled: boolean): Promise<void> {
  return App.SetAppExtensionEnabled(id, enabled);
}

export function ReloadAppExtension(id: string): Promise<void> {
  return App.ReloadAppExtension(id);
}

export function ApproveAppExtension(id: string): Promise<void> {
  return App.ApproveAppExtension(id);
}

export function UninstallAppExtension(id: string): Promise<void> {
  return App.UninstallAppExtension(id);
}

export async function InstallAppExtension(): Promise<InstallAppExtensionResult> {
  return (await App.InstallAppExtension()) as unknown as InstallAppExtensionResult;
}

export async function InstallAppExtensionFromURL(
  url: string,
): Promise<InstallAppExtensionResult> {
  return (await App.InstallAppExtensionFromURL(url)) as unknown as InstallAppExtensionResult;
}

export function ResolveAppExtensionUIAsk(
  requestId: string,
  resultJSON: string,
): Promise<void> {
  return App.ResolveAppExtensionUIAsk(requestId, resultJSON);
}

export async function RunAppExtensionCommand(
  extensionId: string,
  commandId: string,
  argsJSON: string,
): Promise<CallAppExtensionResult> {
  return (await App.RunAppExtensionCommand(
    extensionId,
    commandId,
    argsJSON,
  )) as unknown as CallAppExtensionResult;
}

export async function AppExtensionLogs(id: string): Promise<ExtensionLogLine[]> {
  const list = await App.AppExtensionLogs(id);
  return ((list as unknown as ExtensionLogLine[] | null) ?? []).slice();
}

export async function CallAppExtension(
  extensionId: string,
  method: string,
  paramsJSON: string,
): Promise<CallAppExtensionResult> {
  return (await App.CallAppExtension(
    extensionId,
    method,
    paramsJSON,
  )) as unknown as CallAppExtensionResult;
}

export async function AppExtensionsAssetBase(): Promise<AssetBase> {
  return (await App.AppExtensionsAssetBase()) as unknown as AssetBase;
}
