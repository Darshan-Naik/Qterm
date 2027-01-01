/** Whole percent of a download; 0 until its size is known. */
export function downloadPercent(bytes: number, total: number): number {
  if (!(total > 0) || !(bytes >= 0)) return 0;
  return Math.min(100, Math.round((bytes / total) * 100));
}

type UpdateView = {
  status: string;
  checking: boolean;
  canInstall: boolean;
  bytes: number;
  total: number;
};

/** What the title bar's button says, or null while there is nothing to click. */
export function updateButtonLabel(
  update: UpdateView | null,
  now: { installing: boolean; providersRunning: boolean }
): string | null {
  if (!update) return null;
  const restarting = now.installing || update.status === "installing";
  // A click first fetches anything newer than what is waiting.
  if (now.installing && (update.status === "available" || update.status === "downloading")) {
    return `Downloading ${downloadPercent(update.bytes, update.total)}%`;
  }
  if (restarting) return now.providersRunning ? "Updating…" : "Restarting…";
  return update.status === "ready" && update.canInstall ? "Update" : null;
}

export type UpdateBadge = { label: string; tone: "active" | "waiting" | "error" | "quiet" | "ok"; busy?: boolean };

/** Where the app's update stands, in a word or two, for Settings › Updates. */
export function updateBadge(update: UpdateView | null, now: { installing: boolean; failed: boolean }): UpdateBadge {
  const status = update?.status ?? "idle";
  if (now.installing || status === "installing") return { label: "Restarting", tone: "active", busy: true };
  if (status === "ready") return { label: "Ready to install", tone: "active" };
  if (status === "downloading") {
    return { label: `Downloading ${downloadPercent(update?.bytes ?? 0, update?.total ?? 0)}%`, tone: "active", busy: true };
  }
  if (status === "available") return { label: "Update available", tone: "waiting" };
  if (now.failed) return { label: "Check failed", tone: "error" };
  if (update?.checking) return { label: "Checking", tone: "quiet", busy: true };
  return { label: "Up to date", tone: "ok" };
}

/** The line over everything on Settings › Updates. */
export function updatesSummary(providersReady: number, appReady: boolean, lastChecked: string): string {
  if (providersReady > 0) return `${providersReady} provider ${providersReady === 1 ? "update" : "updates"} ready`;
  if (appReady) return "App update ready to install";
  return lastChecked ? `Last checked: ${lastChecked}` : "App and providers, checked together.";
}

/** What the button's tooltip and the ready toast promise a restart does. */
export function readyHint(version: string, providers: number): string {
  return providers > 0
    ? `Qterm ${version} and ${providers} provider ${providers === 1 ? "update" : "updates"} ready`
    : `Qterm ${version} ready · restarts to install`;
}

export function pluginRefreshToast(names: string[]): { title: string; description: string } | null {
  const list = names.map((name) => name.trim()).filter(Boolean);
  if (list.length === 0) return null;
  const verb = list.length === 1 ? "has" : "have";
  return {
    title: "Agent plugins updated",
    description: `${nameList(list)} now ${verb} the latest Qterm skills and hooks.`,
  };
}

function nameList(names: string[]): string {
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}
