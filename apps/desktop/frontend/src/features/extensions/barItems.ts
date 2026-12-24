import { useMemo } from "react";
import { selectActiveProjectId } from "@/lib/activeProject";
import { useUI } from "@/store/ui";
import { useAppExtensions, useBarRuntime } from "./store";
import type {
  BarItemRuntime,
  ExtensionBarItem,
  ExtensionBottomBarItem,
  ExtensionInfo,
  ExtensionTone,
} from "./types";

/** One button an extension adds to a bar, with what it last asked to show. */
export type ExtensionBarEntry = {
  /** `${extensionId}:${itemId}`, the key ui.* actions address. */
  key: string;
  extension: ExtensionInfo;
  item: ExtensionBottomBarItem;
  runtime?: BarItemRuntime;
  /** False while the extension holds it back. */
  visible: boolean;
};

export const BAR_BUTTON_CLASS =
  "titlebar-no-drag relative inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// With a label the button is a chip: icon, then the extension's text.
export const BAR_CHIP_CLASS =
  "titlebar-no-drag relative flex h-6 shrink-0 items-center gap-1.5 rounded-md border border-border/60 bg-background/60 px-2 text-[10.5px] font-medium tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const TONE_COLOR: Record<ExtensionTone, string> = {
  warning: "var(--color-status-waiting)",
  error: "var(--color-status-error)",
  success: "var(--color-status-success)",
  running: "var(--color-status-running)",
};

/** A label is drawn when the extension set text or segments; otherwise the item is an icon. */
export function hasLabel(runtime?: BarItemRuntime): boolean {
  return Boolean(runtime?.label || runtime?.segments?.length);
}

/** What enabled extensions add to one bar, in manifest `order` (stable for ties). */
export function useExtensionBarItems(bar: "titleBar" | "bottomBar"): ExtensionBarEntry[] {
  const extensions = useAppExtensions();
  const runtime = useBarRuntime();
  return useMemo(() => {
    const out: ExtensionBarEntry[] = [];
    for (const extension of extensions) {
      if (!extension.enabled) continue;
      const items: Array<ExtensionBarItem | ExtensionBottomBarItem> = extension.contributes?.[bar] || [];
      for (const item of items) {
        const key = `${extension.id}:${item.id}`;
        const rt = runtime[key];
        out.push({ key, extension, item, runtime: rt, visible: rt?.visible ?? !item.hidden });
      }
    }
    return out.sort((a, b) => (a.item.order ?? 0) - (b.item.order ?? 0));
  }, [extensions, runtime, bar]);
}

/** What an extension page opened from a bar is told about where the user is. */
export function useBarContext(): Record<string, unknown> {
  const sessionId = useUI((s) => s.focusedSessionId);
  const cwd = useUI((s) => s.sessions.find((x) => x.id === s.focusedSessionId)?.cwd);
  const projectId = useUI((s) => selectActiveProjectId(s) ?? undefined);
  const projectPath = useUI((s) => s.projects.find((p) => p.id === projectId)?.path);
  return useMemo(
    () => ({ sessionId, projectId, projectPath, cwd }),
    [sessionId, projectId, projectPath, cwd]
  );
}
