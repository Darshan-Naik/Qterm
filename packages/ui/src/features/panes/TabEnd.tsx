import { resolveFileTabAbsPath } from "@/features/files/open";
import { useIsUnsaved } from "@/hooks/useUnsaved";
import { parseFileTab } from "@/lib/panelTabs";
import { useUI } from "@/store/ui";
import { PinnedTabButton } from "./PinnedTabButton";
import { TabCloseButton } from "./TabCloseButton";

/** The button at the end of a tab: its cross, or the pin of a pinned one, with a dot for unsaved text. */
export function TabEnd({ tabId, onUnpin, onClose }: { tabId: string; onUnpin?: () => void; onClose: () => void }) {
  const file = parseFileTab(tabId);
  // Where a file is depends on its project's folder.
  const absPath = useUI(() => (file ? resolveFileTabAbsPath(file) : ""));
  const dirty = useIsUnsaved(absPath);
  return onUnpin ? <PinnedTabButton dirty={dirty} onUnpin={onUnpin} /> : <TabCloseButton dirty={dirty} onClose={onClose} />;
}
