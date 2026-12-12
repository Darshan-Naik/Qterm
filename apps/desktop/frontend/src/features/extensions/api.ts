/**
 * App extension bindings. Prefer wailsjs imports once Go App methods are generated;
 * until then call through the same window.go path App.js uses.
 */
import type {
  AssetBase,
  CallAppExtensionResult,
  ExtensionInfo,
  ExtensionLogLine,
  InstallAppExtensionResult,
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

export function ListAppExtensions(): Promise<ExtensionInfo[]> {
  return call<ExtensionInfo[]>("ListAppExtensions");
}

export function SetAppExtensionEnabled(id: string, enabled: boolean): Promise<void> {
  return call<void>("SetAppExtensionEnabled", id, enabled);
}

export function ReloadAppExtension(id: string): Promise<void> {
  return call<void>("ReloadAppExtension", id);
}

export function ApproveAppExtension(id: string): Promise<void> {
  return call<void>("ApproveAppExtension", id);
}

export function UninstallAppExtension(id: string): Promise<void> {
  return call<void>("UninstallAppExtension", id);
}

export function InstallAppExtension(): Promise<InstallAppExtensionResult> {
  return call<InstallAppExtensionResult>("InstallAppExtension");
}

export function InstallAppExtensionFromURL(url: string): Promise<InstallAppExtensionResult> {
  return call<InstallAppExtensionResult>("InstallAppExtensionFromURL", url);
}

export function ResolveAppExtensionUIAsk(requestId: string, resultJSON: string): Promise<void> {
  return call<void>("ResolveAppExtensionUIAsk", requestId, resultJSON);
}

export function RunAppExtensionCommand(
  extensionId: string,
  commandId: string,
  argsJSON: string,
): Promise<CallAppExtensionResult> {
  return call<CallAppExtensionResult>("RunAppExtensionCommand", extensionId, commandId, argsJSON);
}

export function AppExtensionLogs(id: string): Promise<ExtensionLogLine[]> {
  return call<ExtensionLogLine[]>("AppExtensionLogs", id);
}

export function CallAppExtension(
  extensionId: string,
  method: string,
  paramsJSON: string,
): Promise<CallAppExtensionResult> {
  return call<CallAppExtensionResult>("CallAppExtension", extensionId, method, paramsJSON);
}

export function AppExtensionsAssetBase(): Promise<AssetBase> {
  return call<AssetBase>("AppExtensionsAssetBase");
}
