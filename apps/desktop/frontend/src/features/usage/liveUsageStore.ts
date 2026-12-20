import { useSyncExternalStore } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { AgentUsageSnapshot, SyncAgentUsage } from "../../../wailsjs/go/main/App";
import type { AgentUsageReport, UsageRefreshOptions, UsageSnapshot, UsageWindow } from "./types";

// One shared mirror of the live usage snapshot. The title bar pill and the
// Usage window read it, so both open on the last reading without a fetch of
// their own; Go pushes every change as `agent-usage:changed`.

const EMPTY: UsageSnapshot = { reports: [], updatedAt: 0, syncing: false, syncingAdapterIds: [] };

let state: UsageSnapshot = EMPTY;
let bound = false;
const listeners = new Set<() => void>();

function asSnapshot(raw: unknown): UsageSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const reports = (Array.isArray(o.reports) ? o.reports : []) as AgentUsageReport[];
  return {
    reports: reports.filter((r) => r && r.adapterId && r.adapterId !== "plain"),
    updatedAt: typeof o.updatedAt === "number" ? o.updatedAt : 0,
    syncing: Boolean(o.syncing),
    syncingAdapterIds: Array.isArray(o.syncingAdapterIds) ? (o.syncingAdapterIds as string[]) : [],
  };
}

function apply(raw: unknown) {
  const next = asSnapshot(raw);
  if (!next) return;
  state = next;
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!bound) {
    bound = true;
    EventsOn("agent-usage:changed", apply);
    void AgentUsageSnapshot().then(apply).catch(() => undefined);
  }
  return () => {
    listeners.delete(listener);
  };
}

function snapshot() {
  return state;
}

export function useLiveUsage(): UsageSnapshot {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Refresh one provider or all; manual by default, so throttles are skipped. */
export async function refreshLiveUsage(opts: UsageRefreshOptions = {}): Promise<UsageSnapshot> {
  const raw = await SyncAgentUsage({ fresh: true, ...opts });
  apply(raw);
  return state;
}

/** Highest-used limit window on a report, or null when it has none. */
export function peakWindow(report: AgentUsageReport): UsageWindow | null {
  const windows = report.limits?.windows;
  if (!windows || windows.length === 0) return null;
  let peak = windows[0];
  for (let i = 1; i < windows.length; i += 1) {
    if (windows[i].usedPercent > peak.usedPercent) peak = windows[i];
  }
  return peak;
}

export function hasLimits(report: AgentUsageReport): boolean {
  return Boolean(report.limits && report.limits.windows.length > 0);
}

/** Bar fill by how close a window is to its cap. */
export function usageBarTone(percent: number): string {
  if (percent >= 90) return "bg-destructive";
  if (percent >= 80) return "bg-status-waiting";
  return "bg-status-running";
}

/** Text tone for a percentage, muted below the warning line. */
export function usageTextTone(percent: number, calm = "text-muted-foreground"): string {
  if (percent >= 90) return "text-destructive";
  if (percent >= 80) return "text-status-waiting";
  return calm;
}
