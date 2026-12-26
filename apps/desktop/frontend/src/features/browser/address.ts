import { errorMessage } from "@/lib/errorMessage";
import type { BrowserHistoryEntry } from "./types";

/** Short form for a tab title or a list row: host and path, no scheme. */
export function displayUrl(url: string): string {
  if (!url || url === "about:blank") return "";
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "file:") return decodeURIComponent(parsed.pathname);
    return `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return url;
  }
}

/** A tab's label: its title, else its address. */
export function tabLabel(tab: { title: string; url: string }): string {
  return tab.title.trim() || displayUrl(tab.url) || "Browser";
}

/** History rows matching what is typed, best first. */
export function matchHistory(
  rows: BrowserHistoryEntry[],
  typed: string,
  limit = 6
): BrowserHistoryEntry[] {
  const q = typed.trim().toLowerCase();
  if (!q) return [];
  const out: BrowserHistoryEntry[] = [];
  for (const row of rows) {
    if (row.url.toLowerCase().includes(q) || row.title.toLowerCase().includes(q)) {
      out.push(row);
      if (out.length >= limit) break;
    }
  }
  return out;
}

export function errorText(e: unknown, fallback: string): string {
  return errorMessage(e, fallback);
}
