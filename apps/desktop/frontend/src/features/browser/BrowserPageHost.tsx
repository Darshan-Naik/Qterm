import { useEffect, useRef, type ReactNode } from "react";
import { AppWindow, ExternalLink } from "lucide-react";
import { useUI } from "@/store/ui";
import { BrowserLoadError } from "./BrowserLoadError";
import { BrowserStartPage } from "./BrowserStartPage";
import { dockTab } from "./actions";
import { captureTabSnapshot, clearTabSnapshot, useTabSnapshot } from "./snapshot";
import { PagePlaceholder } from "./PagePlaceholder";
import { useNativePageView } from "./useNativePageView";
import type { BrowserTab } from "./types";

type BrowserPageHostProps = {
  tab: BrowserTab | null;
  paneId?: string;
  undocked: boolean;
  shown?: boolean;
  frozen?: boolean;
  overlay?: ReactNode;
  onOpen: (url: string) => void;
};

/**
 * The rectangle a tab's native page is laid over. The page itself is not in
 * the DOM: this element only reserves its place and reports where it is.
 * A cached snapshot sits underneath so opening menus, dialogs, or drawing
 * overlays never reveals a blank surface.
 */
export function BrowserPageHost({
  tab,
  paneId,
  undocked,
  shown = true,
  frozen = false,
  overlay,
  onOpen,
}: BrowserPageHostProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const appMode = useUI((s) => s.appMode);
  const blank = !tab || (tab.url === "about:blank" && !tab.loading);
  const failed = !!tab?.error && !tab.loading;
  const live = !!tab && tab.inApp && !tab.poppedOut && !undocked && !blank && !failed;
  const tabId = live ? tab.id : null;
  const snapshotUrl = useTabSnapshot(tabId);

  useNativePageView(hostRef, tabId, live && shown && appMode === "workspace", frozen, paneId);

  // Warm the snapshot shortly after each page load settles so menus open over
  // the real page with zero flicker.
  useEffect(() => {
    if (!tab) return;
    if (blank) {
      clearTabSnapshot(tab.id);
      return;
    }
    if (!live || !shown || tab.loading || frozen || appMode !== "workspace") return;
    const timer = window.setTimeout(() => {
      void captureTabSnapshot(tab.id, { force: true });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [tab?.id, tab?.url, tab?.loading, tab?.zoom, tab?.device?.id, blank, live, shown, frozen, appMode]);

  const device = tab?.device ?? null;
  return (
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-muted/30">
      <div
        ref={hostRef}
        data-native-page={live && !frozen ? "" : undefined}
        className={
          device
            ? "relative shrink-0 overflow-hidden bg-background shadow-dialog ring-1 ring-border/60"
            : "relative h-full w-full overflow-hidden bg-background"
        }
        style={device ? { width: `min(${device.width}px, 100%)`, height: `min(${device.height}px, 100%)` } : undefined}
      >
        {live && snapshotUrl ? (
          <img
            src={snapshotUrl}
            alt=""
            draggable={false}
            className={
              frozen
                ? "pointer-events-none h-full w-full select-none object-fill"
                : "pointer-events-none h-full w-full select-none object-cover object-top"
            }
          />
        ) : null}
        {live ? overlay : null}
      </div>
      {device && live ? (
        <div className="pointer-events-none absolute bottom-1 right-2 text-micro tabular-nums text-muted-foreground">
          {device.label} · {device.width}×{device.height}
        </div>
      ) : null}
      {failed && tab ? <BrowserLoadError tab={tab} /> : blank ? <BrowserStartPage onOpen={onOpen} /> : null}
      {tab?.poppedOut ? (
        <PagePlaceholder
          icon={AppWindow}
          title="Open in its own window"
          actions={[{ id: "dock", label: "Bring back", onClick: () => dockTab(tab.id) }]}
        />
      ) : tab && !tab.inApp ? (
        <PagePlaceholder icon={ExternalLink} title="Opened in your default browser" />
      ) : tab && undocked && !blank ? (
        <PagePlaceholder icon={AppWindow} title="Pages show in the main window" />
      ) : null}
    </div>
  );
}
