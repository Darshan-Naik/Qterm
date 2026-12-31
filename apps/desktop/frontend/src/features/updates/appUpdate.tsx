import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { checkProviders, onProviderUpdates, updatable, type ProviderUpdate } from "@/features/provider-updates";
import { errorMessage } from "@/lib/errorMessage";
import { openSettings } from "@/store/ui";
import {
  CheckForAppUpdate,
  ConsumePluginRefresh,
  DismissAppUpdated,
  AppUpdateState,
  InstallAppUpdate,
} from "../../../wailsjs/go/main/App";
import { getAppUpdate, subscribeAppUpdate, type AppUpdate } from "./appUpdateStore";
import { providerFollower } from "./providerFollow";
import { downloadPercent, pluginRefreshToast } from "./updateCopy";

/**
 * Everything the updater says in words. Updates fetch themselves silently and
 * the title bar's Update button appears once one is ready, so all that is
 * worth a toast is the answer to a check the user asked for, the "it worked"
 * after a restart, and the agents that restart left to update.
 */

/** One toast, rewritten as the check moves along, rather than a stack of them. */
const TOAST_ID = "app-update";
const PROVIDERS_TOAST_ID = "provider-updates";

// An answer takes the progress toast's place under the same id, and sonner
// keeps whatever that one set unless told otherwise.
const ANSWER = {
  id: TOAST_ID,
  icon: undefined,
  duration: undefined,
  description: undefined,
  action: undefined,
  onDismiss: undefined,
};

const DEV_BUILD = "A development build can't install updates.";

const named = (version: string) => (version ? `Update ${version}` : "An update");

/** Restarts into the ready update. Resolves with why not, "" when the user said no. */
export async function installAppUpdate(): Promise<string | null> {
  try {
    const result = await InstallAppUpdate();
    return result.ok ? null : result.message;
  } catch (e) {
    return errorMessage(e, "Try again in a bit.");
  }
}

let installingFromToast = false;

async function restartFromToast() {
  if (installingFromToast) return;
  installingFromToast = true;
  showProgress("Restarting…");
  const problem = await installAppUpdate();
  installingFromToast = false;
  if (problem === null) return;
  if (problem) toast.error("Couldn't install the update", { ...ANSWER, description: problem });
  else toast.dismiss(TOAST_ID);
}

function showReady(update: AppUpdate, withProviders: boolean) {
  toast.success(`${named(update.latestVersion)} is ready`, {
    ...ANSWER,
    duration: update.canInstall ? 10_000 : undefined,
    description: !update.canInstall
      ? DEV_BUILD
      : withProviders
        ? "Restart to update the app and providers."
        : "Restart now, or click Update in the title bar later.",
    action:
      update.canInstall && update.status !== "installing"
        ? {
            label: "Restart",
            onClick: (event) => {
              // The toast stays, and turns into the restart's own.
              event.preventDefault();
              void restartFromToast();
            },
          }
        : undefined,
  });
}

/** For something still going on. Not sonner's `loading` kind: that one can't be closed. */
function showProgress(title: string, options: { id?: string; percent?: number; onClosed?: () => void } = {}) {
  const { percent } = options;
  toast(title, {
    id: options.id ?? TOAST_ID,
    duration: Infinity,
    icon: <Loader2 className="size-4 animate-spin" />,
    action: undefined,
    onDismiss: options.onClosed,
    description:
      percent === undefined ? undefined : (
        <span className="mt-1 flex items-center gap-2 overflow-hidden">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${percent}%` }}
            />
          </span>
          <span className="w-[5ch] shrink-0 whitespace-nowrap text-right tabular-nums">{percent}%</span>
        </span>
      ),
  });
}

// Ends the follow now running. Asking again starts a fresh one, and two at
// once would have the older one reopening a toast the user closed.
let stopFollowing: (() => void) | null = null;

/**
 * Keeps the toast on a download the user asked about until it ends. Closing it
 * only stops the telling: the download carries on, and the Update button still
 * appears when it is done.
 */
function followDownload(version: string, providers: Promise<ProviderUpdate[]>) {
  stopFollowing?.();
  let withProviders = false;
  void providers.then((list) => {
    withProviders = updatable(list).length > 0;
  });
  let shown = -1;
  const look = () => {
    const update = getAppUpdate();
    if (!update) return;
    if (update.status === "available" || update.status === "downloading") {
      const percent = downloadPercent(update.bytes, update.total);
      if (percent === shown) return;
      shown = percent;
      showProgress(`Downloading update${version ? ` ${version}` : ""}…`, { percent, onClosed: stop });
      return;
    }
    stop();
    if (update.status === "ready") showReady(update, withProviders);
    else if (update.status === "error") {
      toast.error("Couldn't download the update", { ...ANSWER, description: update.message });
    } else toast.dismiss(TOAST_ID);
  };
  const unsubscribe = subscribeAppUpdate(look);
  const stop = () => {
    unsubscribe();
    if (stopFollowing === stop) stopFollowing = null;
  };
  stopFollowing = stop;
  look();
}

function showUpToDate(version: string, behind: number) {
  if (behind === 0) {
    toast.success("You're on the latest version", { ...ANSWER, description: `Qterm ${version}` });
    return;
  }
  toast.success("Qterm is up to date", {
    ...ANSWER,
    duration: 8_000,
    description: `Qterm ${version} · ${behind} provider ${behind === 1 ? "update" : "updates"} available.`,
    action: { label: "Updates", onClick: () => openSettings("updates") },
  });
}

let checking = false;

/** "Check for Updates": the one update flow that talks. */
export async function checkForUpdates(): Promise<void> {
  if (checking) return;
  checking = true;
  stopFollowing?.();
  showProgress("Checking for updates…");
  try {
    const providers = checkProviders("", true, { quiet: true });
    const update = await CheckForAppUpdate();
    switch (update.status) {
      case "error":
        toast.error(
          update.errorPhase === "download" ? "Couldn't download the update" : "Couldn't check for updates",
          { ...ANSWER, description: update.message }
        );
        break;
      case "ready":
      case "installing":
        showReady(update, updatable(await providers).length > 0);
        break;
      case "available":
        if (!update.canInstall) {
          toast.info(`${named(update.latestVersion)} is available`, { ...ANSWER, description: DEV_BUILD });
          break;
        }
        followDownload(update.latestVersion, providers);
        break;
      case "downloading":
        followDownload(update.latestVersion, providers);
        break;
      default:
        showUpToDate(update.currentVersion, updatable(await providers).length);
    }
  } catch (e) {
    toast.error("Couldn't check for updates", { ...ANSWER, description: errorMessage(e, "Try again in a bit.") });
  } finally {
    checking = false;
  }
}

/** Says so, once, when this launch is the first after an update. */
export async function announceAppUpdated(): Promise<void> {
  try {
    const update = await AppUpdateState();
    if (update.status !== "updated") return;
    void DismissAppUpdated();
    toast.success(`Updated to ${update.latestVersion || update.currentVersion}`);
  } catch {
    // Nothing to say.
  }
}

/** Shows the agent updates an app update left for after its restart. */
export function followProviderUpdates(): () => void {
  const follower = providerFollower();
  return onProviderUpdates((list) => {
    const step = follower.next(list);
    if (!step) return;
    const answer = { ...ANSWER, id: PROVIDERS_TOAST_ID };
    if (step.kind === "progress") showProgress(step.title, { id: PROVIDERS_TOAST_ID, onClosed: follower.close });
    else if (step.kind === "gone") toast.dismiss(PROVIDERS_TOAST_ID);
    else if (step.ok) toast.success(step.title, answer);
    else toast.error(step.title, { ...answer, description: step.description });
  });
}

export function showPluginRefresh(raw: unknown): void {
  const names = Array.isArray(raw) ? raw.filter((name): name is string => typeof name === "string") : [];
  const copy = pluginRefreshToast(names);
  if (copy) toast.success(copy.title, { id: "plugin-refresh", description: copy.description });
}

export async function showPluginRefreshFromLaunch(): Promise<void> {
  try {
    showPluginRefresh(await ConsumePluginRefresh());
  } catch {
    // Nothing to say.
  }
}
