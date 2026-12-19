import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import {
  ApproveAppExtension,
  ReloadAppExtension,
  SetAppExtensionAutoUpdate,
  SetAppExtensionEnabled,
  UninstallAppExtension,
} from "../api";
import { refreshExtensions } from "../store";
import type { ExtensionInfo, InstallAppExtensionResult } from "../types";
import { BACKGROUND_LINE, capabilityLabel } from "./model";

// What cards and the details dialog do to an installed extension. Installs
// go through the page, which holds the busy state.

const nameOf = (ext: ExtensionInfo) => ext.name || ext.id;
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e || ""));

export async function reloadExtension(ext: ExtensionInfo): Promise<void> {
  try {
    await ReloadAppExtension(ext.id);
    toast.success(`Reloaded ${nameOf(ext)}`);
  } catch (e) {
    toast.error(`Couldn't reload ${nameOf(ext)}`, { description: messageOf(e) });
  }
  void refreshExtensions();
}

/** Resolves true once it is gone. */
export async function removeExtension(ext: ExtensionInfo): Promise<boolean> {
  const kind = ext.source?.kind;
  const ok = await confirm({
    title: `Remove ${nameOf(ext)}?`,
    description:
      kind === "link"
        ? "Its folder stays where it is. What it stored in the app is deleted."
        : kind === "builtin"
          ? "What it stored in the app is deleted."
          : "Its files and what it stored in the app are deleted.",
    confirmLabel: "Remove",
    destructive: true,
  });
  if (!ok) return false;
  try {
    await UninstallAppExtension(ext.id);
  } catch (e) {
    toast.error(`Couldn't remove ${nameOf(ext)}`, { description: messageOf(e) });
    return false;
  }
  void refreshExtensions();
  return true;
}

export async function approveExtension(ext: ExtensionInfo): Promise<void> {
  const asks = [
    ...(ext.pending ?? []).map(capabilityLabel),
    ...(ext.background === "needs-approval" ? [BACKGROUND_LINE] : []),
  ];
  const ok = await confirm({
    title: `Allow ${nameOf(ext)} to do more?`,
    description: `It now asks to: ${asks.join("; ")}.`,
    confirmLabel: "Allow",
  });
  if (ok) await ApproveAppExtension(ext.id);
}

export function setExtensionEnabled(ext: ExtensionInfo, enabled: boolean): void {
  void SetAppExtensionEnabled(ext.id, enabled).catch((e) =>
    toast.error(`Couldn't switch ${nameOf(ext)}`, { description: messageOf(e) }),
  );
}

export function setExtensionAutoUpdate(ext: ExtensionInfo, on: boolean): void {
  void SetAppExtensionAutoUpdate(ext.id, on);
}

/** Toasts the outcome of an install; a declined one says nothing. */
export function reportInstall(res: InstallAppExtensionResult | null, verb = "Installed"): void {
  if (!res?.ok) {
    toast.error("Couldn't install the extension", { description: res?.error || undefined });
    return;
  }
  if (res.installed && res.extension) toast.success(`${verb} ${res.extension.name || res.extension.id}`);
}
