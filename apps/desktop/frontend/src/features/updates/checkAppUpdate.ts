import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import { uiStore, type AppUpdateInfo } from "@/store/ui";
import {
  ApplyAppUpdateAndRestart,
  CheckForAppUpdate,
  ConsumeAppUpdated,
  ConsumePluginRefresh,
  ListUpdateRisk,
  SkipAppUpdate,
  StartAppUpdateDownload,
} from "../../../wailsjs/go/main/App";
import { countAgentTasks, restartUpdateLabel, updateInstallWarning } from "./updateInstallWarning";
import { applyUpdateProgress, applyUpdateStatus, pluginRefreshToast, updatedToastCopy } from "./updateStatus";
import {
  dismissAppUpdateToast,
  resetUpdateToastDismissals,
  showCheckErrorToast,
  showCheckingUpdateToast,
  showInstallErrorToast,
  showUpToDateToast,
  syncAppUpdateToast,
} from "./updateToast";

export type AppUpdateStatus = AppUpdateInfo;

let userTriggeredDownload = false;
let restartInFlight = false;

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

function presentToast(status: AppUpdateStatus | null, opts?: { force?: boolean; showError?: boolean }): void {
  syncAppUpdateToast(status, {
    force: opts?.force,
    showError: opts?.showError ?? userTriggeredDownload,
    onRestart: () => {
      void restartToUpdate();
    },
    onRetry: () => {
      void startAppUpdateDownload();
    },
  });
}

export function rememberAppUpdate(status: AppUpdateStatus | null) {
  uiStore.set({ appUpdate: status });
}

export function handleIncomingAppUpdate(raw: unknown) {
  const status = asStatus(raw);
  if (!status) return;
  const next = applyUpdateStatus(uiStore.get().appUpdate, status);
  rememberAppUpdate(next);
  if (next.available && !next.skipped && (next.state === "downloading" || next.state === "ready")) {
    presentToast(next);
  }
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
  if (!next) return;
  rememberAppUpdate(next);
  presentToast(next);
  if (next.state === "ready" || next.state === "error") {
    userTriggeredDownload = false;
  }
}

export function showCurrentUpdateToast(): void {
  const status = uiStore.get().appUpdate;
  if (!status?.available) return;
  presentToast(status, { force: true, showError: true });
}

export async function startAppUpdateDownload(): Promise<void> {
  userTriggeredDownload = true;
  resetUpdateToastDismissals();
  const cur = uiStore.get().appUpdate;
  if (cur?.available) {
    if (cur.state === "ready") {
      presentToast(cur, { force: true });
      return;
    }
    presentToast({ ...cur, state: "downloading", error: "" }, { force: true });
  }
  try {
    await StartAppUpdateDownload();
  } catch (e: unknown) {
    userTriggeredDownload = false;
    const err = e as { message?: string };
    const latest = uiStore.get().appUpdate;
    if (latest) {
      const failed = { ...latest, state: "error", error: String(err?.message || e || "Download failed.") };
      rememberAppUpdate(failed);
      presentToast(failed, { force: true, showError: true });
    } else {
      showCheckErrorToast(String(err?.message || e || "Try again in a bit."));
    }
  }
}

export async function remindLaterAppUpdate(status?: AppUpdateStatus | null): Promise<void> {
  const cur = status || uiStore.get().appUpdate;
  const version = cur?.latestVersion || "";
  if (version) {
    await skipAppUpdate(version);
  }
  dismissAppUpdateToast();
}

/** What restarting now would kill, as restart-confirm copy. Null when all sessions are idle. */
export async function loadUpdateRiskWarning(): Promise<ReturnType<typeof updateInstallWarning>> {
  let busy: { name: string; commands: string[] }[] = [];
  let workingSessions: string[] = [];
  try {
    const risk = (await ListUpdateRisk()) as {
      busy?: Array<{ name?: unknown; commands?: unknown }>;
      workingSessions?: unknown;
    } | null;
    if (Array.isArray(risk?.busy)) {
      busy = risk.busy.map((row) => ({
        name: String(row?.name || "Terminal"),
        commands: Array.isArray(row?.commands) ? row.commands.map(String) : [],
      }));
    }
    if (Array.isArray(risk?.workingSessions)) {
      workingSessions = risk.workingSessions.map(String).filter(Boolean);
    }
  } catch {
    // Agent-hook activity still covers in-progress work.
  }
  return updateInstallWarning({
    sessionCount: 0,
    busy,
    workingSessions,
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
    showInstallErrorToast(String(err?.message || e || "Try again in a bit."));
    return false;
  }
}

/**
 * Restart into a ready update. Restarts right away when all sessions are idle;
 * shows a confirmation dialog first if any session or command is still running.
 */
export async function restartToUpdate(): Promise<boolean> {
  const status = uiStore.get().appUpdate;
  if (!status || status.state !== "ready") return false;
  if (restartInFlight) return false;
  restartInFlight = true;
  try {
    const warning = await loadUpdateRiskWarning();
    if (warning) {
      const confirmed = await confirm({
        title: warning.title,
        description: warning.description,
        confirmLabel: restartUpdateLabel,
        cancelLabel: "Cancel",
        destructive: true,
      });
      if (!confirmed) return false;
    }
    return await applyReadyAppUpdate();
  } finally {
    restartInFlight = false;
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
  showCheckingUpdateToast();
  try {
    const status = await fetchAppUpdate();
    if (!status.available) {
      showUpToDateToast(status.currentVersion);
      return status;
    }
    userTriggeredDownload = true;
    resetUpdateToastDismissals();
    if (status.state === "ready") {
      presentToast(status, { force: true });
      return status;
    }
    presentToast({ ...status, state: "downloading", error: "" }, { force: true });
    if (status.state !== "downloading") {
      void StartAppUpdateDownload().catch((e: unknown) => {
        const err = e as { message?: string };
        const latest = uiStore.get().appUpdate;
        if (!latest) return;
        const failed = { ...latest, state: "error", error: String(err?.message || e || "Download failed.") };
        rememberAppUpdate(failed);
        presentToast(failed, { force: true, showError: true });
      });
    }
    return status;
  } catch (e: unknown) {
    const err = e as { message?: string };
    showCheckErrorToast(String(err?.message || e || "Try again in a bit."));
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
