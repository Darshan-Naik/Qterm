import { useRef } from "react";
import { parsePanelTab } from "@/lib/panelTabs";

/**
 * A review and a pull request keep their place while another tab of the pane is
 * in front: where they were scrolled to, what was folded, a comment being
 * written. Files don't need it (their editor's place and edits are kept) and
 * an editor each would be heavy.
 */
function staysUp(tabId: string): boolean {
  const kind = parsePanelTab(tabId)?.kind;
  return kind === "review" || kind === "pull-request";
}

/** The pane's tabs that stay mounted: those of that kind shown so far, the front one included. */
export function useKeptTabs(tabs: readonly string[], front: string): string[] {
  const shown = useRef(new Set<string>());
  if (staysUp(front)) shown.current.add(front);
  const kept = tabs.filter((id) => shown.current.has(id));
  // A closed tab opens afresh.
  if (kept.length !== shown.current.size) shown.current = new Set(kept);
  return kept;
}
