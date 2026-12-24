import type { NetworkDetail, NetworkEntry } from "../../../bindings/qterm/internal/browser/models";

export type { NetworkDetail, NetworkEntry };

const MAX_ROWS = 400;

/** The rows to show: the latest, whatever the log holds. */
export function networkRows(log: NetworkEntry[] | null | undefined): NetworkEntry[] {
  return (log ?? []).slice(-MAX_ROWS);
}

/** A request with no answer or an error status. Not one still waiting, nor one the page gave up on. */
export function isFailedRequest(entry: NetworkEntry): boolean {
  if (entry.pending || entry.error === "cancelled") return false;
  return Boolean(entry.error) || entry.status === 0 || entry.status >= 400;
}

export function requestStatus(entry: NetworkEntry): string {
  if (entry.pending) return "…";
  if (entry.error === "cancelled") return "CANCEL";
  return entry.error || entry.status === 0 ? "ERR" : String(entry.status);
}

export function requestStatusClass(entry: NetworkEntry): string {
  if (entry.pending || entry.error === "cancelled") return "bg-muted text-muted-foreground";
  if (entry.error || entry.status === 0 || entry.status >= 500) {
    return "bg-destructive/15 text-destructive";
  }
  if (entry.status >= 400) return "bg-rose-500/15 text-rose-500";
  if (entry.status >= 300) return "bg-amber-500/15 text-amber-500";
  if (entry.status >= 200) return "bg-emerald-500/15 text-emerald-500";
  return "bg-muted text-muted-foreground";
}

export function matchesRequest(entry: NetworkEntry, needle: string): boolean {
  if (!needle) return true;
  return [entry.url, entry.method, entry.type, String(entry.status), entry.error ?? ""].some((v) =>
    v.toLowerCase().includes(needle)
  );
}

export function formatSize(bytes?: number): string {
  if (!bytes || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDuration(ms?: number): string {
  if (ms === undefined || ms < 0) return "";
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

/** The last part of the address, the way a request is usually named. */
export function requestName(url: string): string {
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split("/").filter(Boolean).pop();
    return (last ?? parsed.host) + parsed.search;
  } catch {
    return url;
  }
}

/** JSON reads better indented; anything else is shown as it came. */
export function prettyText(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}
