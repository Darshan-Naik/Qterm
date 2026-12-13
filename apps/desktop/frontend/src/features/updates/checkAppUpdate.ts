import { toast } from "sonner";
import { uiStore, type AppUpdateInfo } from "@/store/ui";
import {
  ApplyAppUpdateAndRestart,
  CheckForAppUpdate,
  ConsumeAppUpdated,
  ListUpdateRisk,
  SkipAppUpdate,
} from "../../../wailsjs/go/main/App";
import { countAgentTasks, updateInstallWarning } from "./updateInstallWarning";
import { applyUpdateProgress, applyUpdateStatus, pluginRefreshToast, updatedToastCopy } from "./updateStatus";
import { ConsumePluginRefresh } from "../../../wailsjs/go/main/App";

export type AppUpdateStatus = AppUpdateInfo;

const TOAST_ID = "app-update";

let dialogOpen = false;
const dialogListeners = new Set<(open: boolean) => void>();

function emitDialog() {
  for (const listener of dialogListeners) listener(dialogOpen);
}

export function openUpdateDialog() {
  dialogOpen = true;
  emitDialog();
}

export function closeUpdateDialog() {
  dialogOpen = false;
  emitDialog();
}

export function subscribeUpdateDialog(listener: (open: boolean) => void): () => void {
  dialogListeners.add(listener);
  listener(dialogOpen);
  return () => {
    dialogListeners.delete(listener);
  };
}

function asStatus(raw: unknown): AppUpdateStatus | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  return {
    available: Boolean(o.available),
    currentVersion: String(o.currentVersion || ""),
    latestVersion: String(o.latestVersion || ""),
    downloadUrl: String(o.downloadUrl || ""),
    releaseUrl: String(o.releaseUrl || ""),
    releaseNotes: String(o.releaseNotes || ""),
    skipped: Boolean(o.skipped),
    state: String(o.state || ""),
    bytes: Number(o.bytes || 0),
    total: Number(o.total || 0),
    error: String(o.error || ""),
  };
}

export function rememberAppUpdate(status: AppUpdateStatus | null) {
  uiStore.set({ appUpdate: status });
}

export function mergeUpdateProgress(raw: unknown) {
  if (!raw || typeof raw !== "object") return;
  const o = raw as Record<string, unknown>;
  const next = applyUpdateProgress(uiStore.get().appUpdate, {
    version: String(o.version || ""),
    state: String(o.state || ""),
    bytes: Number(o.bytes || 0),
    total: Number(o.total || 0),
    error: String(o.error || ""),
  });
  if (next) rememberAppUpdate(next);
}

export async function remindLaterAppUpdate(status?: AppUpdateStatus | null): Promise<void> {
  const cur = status || uiStore.get().appUpdate;
  const version = cur?.latestVersion || "";
  if (version) {
    await skipAppUpdate(version);
  }
  closeUpdateDialog();
  toast.dismiss(TOAST_ID);
}

/** What restarting now would kill, as restart-confirm copy. Null when nothing is running. */
export async function loadUpdateRiskWarning(): Promise<ReturnType<typeof updateInstallWarning>> {
  let busy: { name: string; commands: string[] }[] = [];
  try {
    const risk = await ListUpdateRisk();
    if (Array.isArray(risk?.busy)) {
      busy = risk.busy.map((row) => ({
        name: String(row?.name || "Terminal"),
        commands: Array.isArray(row?.commands) ? row.commands.map(String) : [],
      }));
    }
  } catch {
    // Agent-hook activity still covers in-progress work.
  }
  return updateInstallWarning({
    sessionCount: 0,
    busy,
    agentTasks: countAgentTasks(uiStore.get().paneAnimations),
  });
}

/** Restart into the downloaded update. False when it could not (the error is toasted). */
export async function applyReadyAppUpdate(): Promise<boolean> {
  const status = uiStore.get().appUpdate;
  if (!status || status.state !== "ready") return false;
  try {
    await ApplyAppUpdateAndRestart();
    return true;
  } catch (e: unknown) {
    const err = e as { message?: string };
    toast.error("Could not install the update", {
      id: TOAST_ID,
      description: String(err?.message || e || "Try again in a bit."),
    });
    return false;
  }
}

export async function fetchAppUpdate(): Promise<AppUpdateStatus> {
  const status = asStatus(await CheckForAppUpdate());
  if (!status) {
    throw new Error("Could not check for updates");
  }
  const prev = uiStore.get().appUpdate;
  rememberAppUpdate(applyUpdateStatus(prev, status));
  return uiStore.get().appUpdate as AppUpdateStatus;
}

export async function runManualUpdateCheck(): Promise<AppUpdateStatus | null> {
  try {
    const status = await fetchAppUpdate();
    if (!status.available) {
      toast.success("You're up to date", {
        id: TOAST_ID,
        description: status.currentVersion
          ? `Qterm ${status.currentVersion} is the latest release.`
          : "No newer release was found.",
      });
      return status;
    }
    openUpdateDialog();
    return status;
  } catch (e: unknown) {
    const err = e as { message?: string };
    toast.error("Could not check for updates", {
      id: TOAST_ID,
      description: String(err?.message || e || "Try again in a bit."),
    });
    return null;
  }
}

export async function skipAppUpdate(version: string): Promise<void> {
  await SkipAppUpdate(version);
  const cur = uiStore.get().appUpdate;
  if (!cur) return;
  rememberAppUpdate({ ...cur, skipped: Boolean(version.trim()) });
}

export async function showInstalledUpdateToast(): Promise<void> {
  try {
    const applied = await ConsumeAppUpdated();
    const to = String(applied?.to || "").trim();
    if (!to) return;
    const copy = updatedToastCopy(String(applied?.from || ""), to);
    toast.success(copy.title, { description: copy.description });
  } catch {
    // Launch still works if this IPC is missing on an older helper.
  }
}

const PLUGIN_TOAST_ID = "plugin-refresh";

export function showPluginRefreshToast(raw?: unknown): void {
  const names = Array.isArray(raw) ? raw.filter((name): name is string => typeof name === "string") : [];
  const copy = pluginRefreshToast(names);
  if (!copy) return;
  toast.success(copy.title, { id: PLUGIN_TOAST_ID, description: copy.description });
}

export async function showPluginRefreshFromLaunch(): Promise<void> {
  try {
    const names = await ConsumePluginRefresh();
    showPluginRefreshToast(names);
  } catch {
    // Launch still works if this IPC is missing on an older helper.
  }
}

export { asStatus };
