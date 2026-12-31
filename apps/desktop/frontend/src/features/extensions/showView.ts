import { isToolsSidebarOpen, openToolsSidebar } from "@/features/sidebar/toolsToggle";
import { showLeftSidebar } from "@/lib/sidebars";
import { uiStore } from "@/store/ui";
import { patchBarRuntime } from "./store";
import type { ExtensionInfo } from "./types";

/** Shows one of an extension's sidebar views, opening the sidebar it is in. False when it has no such view. */
export function showExtensionView(ext: ExtensionInfo, viewId: string): boolean {
  const view = ext.contributes?.sidebar?.find((v) => v.id === viewId);
  if (!view) return false;
  const key = `${ext.id}:${viewId}`;
  // Asking to see it is asking for it to be there.
  patchBarRuntime(key, { visible: true });
  if (view.side === "left") {
    showLeftSidebar();
    window.dispatchEvent(new CustomEvent("qterm:show-extension-left", { detail: key }));
  } else if ((view.placement || "tab") === "tab") {
    openToolsSidebar(`ext:${key}`);
  } else if (!isToolsSidebarOpen(uiStore.get().sidebarView)) {
    openToolsSidebar();
  }
  return true;
}
