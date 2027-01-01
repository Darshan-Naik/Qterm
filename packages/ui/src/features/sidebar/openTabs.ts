import { collectSessionIds, useUI, type SplitNode } from "@/store/ui";

let tree: SplitNode | null = null;
let ids: ReadonlySet<string> = new Set();

/** The tabs open in the panes. The same set until one opens or closes, so it can be selected from the store. */
function openTabs(now: SplitNode | null): ReadonlySet<string> {
  if (now === tree) return ids;
  tree = now;
  const next = collectSessionIds(now);
  if (next.length !== ids.size || next.some((id) => !ids.has(id))) ids = new Set(next);
  return ids;
}

export const useOpenTabs = (): ReadonlySet<string> => useUI((s) => openTabs(s.splitTree));
