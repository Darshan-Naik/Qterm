import { useRef } from "react";
import { mediaKindOf, previewKindOf } from "@/features/files/fileKinds";
import { parsePanelTab } from "@/lib/panelTabs";
import { uiStore } from "@/store/ui";

/**
 * Tabs that keep their place while another of the pane is in front: where they
 * were scrolled to, what was folded, a comment being written. A file as text
 * and a diff aren't among them: an editor each would be heavy, and where they
 * were left is kept without one. A video or a song would play on unseen.
 */
function staysUp(tabId: string): boolean {
  const tab = parsePanelTab(tabId);
  if (!tab || tab.kind === "diff") return false;
  if (tab.kind !== "file") return true;
  const media = mediaKindOf(tab.path);
  if (media) return media === "image" || media === "pdf";
  return !!previewKindOf(tab.path) && !uiStore.get().tabStates[tabId]?.source;
}

/** The pane's panel tabs to have on the page: the front one, and those shown before that stay up. */
export function useKeptTabs(tabs: readonly string[], front: string): string[] {
  const shown = useRef(new Set<string>());
  if (parsePanelTab(front)) shown.current.add(front);
  // A closed tab opens afresh.
  const kept = [...shown.current].filter((id) => id === front || (tabs.includes(id) && staysUp(id)));
  if (kept.length !== shown.current.size) shown.current = new Set(kept);
  return kept;
}
