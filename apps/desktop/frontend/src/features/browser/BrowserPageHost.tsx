import { useRef } from "react";
import { AppWindow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUI } from "@/store/ui";
import { BrowserStartPage } from "./BrowserStartPage";
import { dockTab } from "./actions";
import { useNativePageView } from "./useNativePageView";
import type { BrowserTab } from "./types";

type BrowserPageHostProps = {
  tab: BrowserTab | null;
  undocked: boolean;
  onOpen: (url: string) => void;
};

/**
 * The rectangle a tab's native page is laid over. The page itself is not in
 * the DOM: this element only reserves its place and reports where it is.
 * In device mode the rectangle is the device's size, centred.
 */
export function BrowserPageHost({ tab, undocked, onOpen }: BrowserPageHostProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const appMode = useUI((s) => s.appMode);
  const blank = !tab || (tab.url === "about:blank" && !tab.loading);
  const live = !!tab && tab.inApp && !tab.poppedOut && !undocked && !blank;
  useNativePageView(hostRef, live ? tab.id : null, live && appMode === "workspace");

  const device = tab?.device ?? null;
  return (
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-muted/30">
      <div
        ref={hostRef}
        className={device ? "shrink-0 bg-background shadow-sm ring-1 ring-border/60" : "h-full w-full bg-background"}
        style={device ? { width: `min(${device.width}px, 100%)`, height: `min(${device.height}px, 100%)` } : undefined}
      />
      {device && live ? (
        <div className="pointer-events-none absolute bottom-1 right-2 text-[10px] tabular-nums text-muted-foreground">
          {device.label} · {device.width}×{device.height}
        </div>
      ) : null}
      {blank ? <BrowserStartPage onOpen={onOpen} /> : null}
      {tab && tab.poppedOut ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-sidebar text-[12px] text-muted-foreground">
          <AppWindow className="size-5" />
          <span>Open in its own window</span>
          <Button size="sm" variant="secondary" className="h-7 text-[11.5px]" onClick={() => dockTab(tab.id)}>
            Bring back
          </Button>
        </div>
      ) : null}
      {tab && !tab.inApp ? (
        <div className="absolute inset-0 flex items-center justify-center bg-sidebar px-6 text-center text-[12px] text-muted-foreground">
          Opened in your system browser.
        </div>
      ) : null}
      {undocked && tab && !tab.poppedOut && tab.inApp ? (
        <div className="absolute inset-0 flex items-center justify-center bg-sidebar px-6 text-center text-[12px] text-muted-foreground">
          Pages show in the main window.
        </div>
      ) : null}
    </div>
  );
}
