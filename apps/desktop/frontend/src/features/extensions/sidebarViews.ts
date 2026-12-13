import { useMemo } from "react";
import { useAppExtensions, useBarRuntime } from "./store";
import type { ExtensionInfo, ExtensionSidebarView } from "./types";

export type ShownSidebarView = {
  /** `${extensionId}:${viewId}`, the key ui.setVisible addresses. */
  key: string;
  extension: ExtensionInfo;
  view: ExtensionSidebarView;
  placement: "tab" | "top" | "bottom";
};

/** Where an app tab sits among extension tabs (extensions without an order go last). */
export const APP_TAB_ORDER = { files: 100, git: 200, session: 300 } as const;
export const DEFAULT_EXTENSION_TAB_ORDER = 1000;

/**
 * Sidebar views on one side that are showing: honours `side`, `hidden`,
 * runtime ui.setVisible, `when: "git"`, then sorts by `order` (stable).
 */
export function useExtensionSidebarViews(side: "left" | "right", isGit: boolean): ShownSidebarView[] {
  const extensions = useAppExtensions();
  const runtime = useBarRuntime();
  return useMemo(() => {
    const out: ShownSidebarView[] = [];
    for (const extension of extensions) {
      if (!extension.enabled) continue;
      for (const view of extension.contributes?.sidebar || []) {
        if ((view.side || "right") !== side) continue;
        if (view.when === "git" && !isGit) continue;
        const key = `${extension.id}:${view.id}`;
        if (!(runtime[key]?.visible ?? !view.hidden)) continue;
        out.push({ key, extension, view, placement: view.placement || "tab" });
      }
    }
    return out.sort(
      (a, b) =>
        (a.view.order ?? DEFAULT_EXTENSION_TAB_ORDER) - (b.view.order ?? DEFAULT_EXTENSION_TAB_ORDER)
    );
  }, [extensions, runtime, side, isGit]);
}
