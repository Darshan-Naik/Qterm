import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { AppUpdateInfo } from "@/store/ui";
import { downloadPercent, friendlyUpdateError, restartUpdateLabel, tryAgainLabel } from "./updateInstallWarning";

export const APP_UPDATE_TOAST_ID = "app-update";

// Clears progress-toast overrides when replacing the same toast id with a
// completed or error state.
const RESET = {
  id: APP_UPDATE_TOAST_ID,
  icon: undefined,
  duration: undefined,
  description: undefined,
  action: undefined,
  onDismiss: undefined,
};

let dismissedDownloadVersion: string | null = null;
let dismissedReadyVersion: string | null = null;
let lastRenderedKey = "";

export function dismissAppUpdateToast(): void {
  lastRenderedKey = "";
  toast.dismiss(APP_UPDATE_TOAST_ID);
}

export function resetUpdateToastDismissals(): void {
  dismissedDownloadVersion = null;
  dismissedReadyVersion = null;
  lastRenderedKey = "";
}

export function showCheckingUpdateToast(): void {
  lastRenderedKey = "checking";
  toast("Checking for updates...", {
    id: APP_UPDATE_TOAST_ID,
    duration: Infinity,
    icon: <Loader2 className="size-4 animate-spin" />,
    description: undefined,
    action: undefined,
    onDismiss: undefined,
  });
}

export function showUpToDateToast(currentVersion: string): void {
  lastRenderedKey = "";
  toast.success("You're up to date", {
    ...RESET,
    description: currentVersion
      ? `Qterm ${currentVersion} is the latest release.`
      : "No newer release was found.",
  });
}

export function showCheckErrorToast(message: string): void {
  lastRenderedKey = "";
  toast.error("Could not check for updates", {
    ...RESET,
    description: message || "Try again in a bit.",
  });
}

export function showInstallErrorToast(message: string): void {
  lastRenderedKey = "";
  toast.error("Could not install the update", {
    ...RESET,
    description: message || "Try again in a bit.",
  });
}

/**
 * Syncs the single update toast with the current download/ready state:
 * - downloading: simple progress toast ("Downloading Qterm vX.Y.Z" + bar)
 * - ready: updates in place to "Qterm X.Y.Z is ready" with a Restart button
 * - error: shows a retryable error toast (only when forced or user-initiated)
 */
export function syncAppUpdateToast(
  status: AppUpdateInfo | null,
  handlers: {
    onRestart: () => void;
    onRetry: () => void;
    force?: boolean;
    showError?: boolean;
  },
): void {
  if (!status || !status.available || status.skipped) return;
  const version = status.latestVersion.trim();
  const state = status.state;

  if (handlers.force) {
    dismissedDownloadVersion = null;
    dismissedReadyVersion = null;
    lastRenderedKey = "";
  }

  if (state === "ready") {
    dismissedDownloadVersion = null;
    if (!handlers.force && dismissedReadyVersion === version) return;
    const key = `ready:${version}`;
    if (lastRenderedKey === key) return;
    lastRenderedKey = key;
    const title = version ? `Qterm ${version} is ready` : "Update is ready";
    toast.success(title, {
      id: APP_UPDATE_TOAST_ID,
      icon: undefined,
      duration: Infinity,
      description: "Restart Qterm to install this update.",
      onDismiss: () => {
        dismissedReadyVersion = version;
        if (lastRenderedKey === key) lastRenderedKey = "";
      },
      action: {
        label: restartUpdateLabel,
        onClick: (event) => {
          event.preventDefault();
          handlers.onRestart();
        },
      },
    });
    return;
  }

  if (state === "downloading" || (handlers.force && state !== "error")) {
    if (!handlers.force && dismissedDownloadVersion === version) return;
    const pct = downloadPercent(status.bytes, status.total);
    const key = `downloading:${version}:${pct ?? "indeterminate"}`;
    if (lastRenderedKey === key) return;
    lastRenderedKey = key;
    const title = version ? `Downloading v${version}` : "Downloading update";
    toast(title, {
      id: APP_UPDATE_TOAST_ID,
      duration: Infinity,
      icon: <Loader2 className="size-4 animate-spin" />,
      action: undefined,
      onDismiss: () => {
        dismissedDownloadVersion = version;
        if (lastRenderedKey === key) lastRenderedKey = "";
      },
      description: (
        <span className="mt-1 flex items-center gap-2 overflow-hidden">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
            <span
              className={
                pct == null
                  ? "block h-full w-1/3 animate-pulse rounded-full bg-primary"
                  : "block h-full rounded-full bg-primary transition-[width] duration-300"
              }
              style={pct == null ? undefined : { width: `${pct}%` }}
            />
          </span>
          <span className="w-[5ch] shrink-0 whitespace-nowrap text-right tabular-nums">
            {pct == null ? "..." : `${pct}%`}
          </span>
        </span>
      ),
    });
    return;
  }

  if (state === "error" && (handlers.force || handlers.showError)) {
    const key = `error:${version}:${status.error}`;
    if (lastRenderedKey === key) return;
    lastRenderedKey = key;
    toast.error("Could not download the update", {
      ...RESET,
      description: friendlyUpdateError(status.error),
      action: {
        label: tryAgainLabel,
        onClick: () => {
          handlers.onRetry();
        },
      },
    });
  }
}
