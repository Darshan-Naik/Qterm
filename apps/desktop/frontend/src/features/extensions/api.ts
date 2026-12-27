import * as App from "../../../wailsjs/go/main/App";
import type {
  AssetBase,
  CallAppExtensionResult,
  CatalogList,
  ExtensionInfo,
  ExtensionLogLine,
  InstallAppExtensionResult,
  LineNote,
} from "./types";

export async function ListAppExtensions(): Promise<ExtensionInfo[]> {
  const list = await App.ListAppExtensions();
  return ((list as unknown as ExtensionInfo[] | null) ?? []).slice();
}

export function SetAppExtensionEnabled(id: string, enabled: boolean): Promise<void> {
  return App.SetAppExtensionEnabled(id, enabled);
}

/** Holds every extension off, or lets the ones that are on run again. */
export function SetAppExtensionsPaused(on: boolean): Promise<void> {
  return App.SetAppExtensionsPaused(on);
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

export function EmitAppExtensionEvent(name: string, payloadJSON: string): Promise<void> {
  return App.EmitAppExtensionEvent(name, payloadJSON);
}

export async function InstallAppExtensionFromFolder(
  folder: string,
  link: boolean,
): Promise<InstallAppExtensionResult> {
  return (await App.InstallAppExtensionFromFolder(folder, link)) as unknown as InstallAppExtensionResult;
}

export async function InstallAppExtensionFromCatalog(
  folder: string,
): Promise<InstallAppExtensionResult> {
  return (await App.InstallAppExtensionFromCatalog(folder)) as unknown as InstallAppExtensionResult;
}

export async function UpdateAppExtension(id: string): Promise<InstallAppExtensionResult> {
  return (await App.UpdateAppExtension(id)) as unknown as InstallAppExtensionResult;
}

export async function ListAppExtensionCatalog(fresh: boolean): Promise<CatalogList> {
  const list = (await App.ListAppExtensionCatalog(fresh)) as unknown as CatalogList | null;
  return { entries: list?.entries ?? [], error: list?.error || undefined };
}

export function AppExtensionReadme(kind: "installed" | "catalog", key: string): Promise<string> {
  return App.AppExtensionReadme(kind, key);
}

export function SetAppExtensionAutoUpdate(id: string, on: boolean): Promise<void> {
  return App.SetAppExtensionAutoUpdate(id, on);
}

export function RevealAppExtension(id: string): Promise<void> {
  return App.RevealAppExtension(id);
}

export async function AppExtensionLineNote(
  projectId: string,
  path: string,
  line: number,
  version: number
): Promise<LineNote | null> {
  return ((await App.AppExtensionLineNote(projectId, path, line, version)) as LineNote | null) ?? null;
}
