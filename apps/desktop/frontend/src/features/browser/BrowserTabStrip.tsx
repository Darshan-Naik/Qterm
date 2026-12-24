import { AppWindow, Globe, Loader2, PanelRightOpen, X } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { cn } from "@/lib/utils";
import { closeTab, dockTab, popOutTab } from "./actions";
import { tabLabel } from "./address";
import { captureTabSnapshot } from "./snapshot";
import type { BrowserTab } from "./types";

type BrowserTabStripProps = {
  tabs: BrowserTab[];
  activeId: string | null;
  accentColor: string | null;
  undocked: boolean;
  onSelect: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onCloseEmpty: () => void;
};

/**
 * Browser tab bar styled to align flush with workspace pane tabs:
 * project accent line on top, icon + title + close button per tab,
 * with a right-click context menu for bulk close and window actions.
 */
export function BrowserTabStrip({
  tabs,
  activeId,
  accentColor,
  undocked,
  onSelect,
  onClose,
  onCloseEmpty,
}: BrowserTabStripProps) {
  const showPlaceholder = tabs.length === 0;

  const closeOthers = (keepId: string) => {
    for (const t of tabs) {
      if (t.id !== keepId) closeTab(t.id);
    }
  };

  const closeToRight = (index: number) => {
    for (const t of tabs.slice(index + 1)) {
      closeTab(t.id);
    }
  };

  const closeAll = () => {
    for (const t of tabs) closeTab(t.id);
    onCloseEmpty();
  };

  return (
    <div
      className={cn(
        "relative flex shrink-0 select-none items-stretch bg-rail shadow-[inset_0_-1px_0_var(--border)]",
        undocked
          ? "h-[var(--titlebar-height)] transition-[padding] duration-200 ease-out titlebar-drag"
          : "h-[35px] titlebar-no-drag"
      )}
      style={undocked ? { paddingLeft: "var(--traffic-inset)" } : undefined}
      onDoubleClick={undocked ? handleTitlebarDoubleClick : undefined}
    >
      <div className="flex min-w-0 flex-1 items-stretch overflow-x-auto titlebar-no-drag [scrollbar-width:none]">
        {showPlaceholder ? (
          <div className="group/btab relative flex min-w-[116px] max-w-[200px] shrink-0 items-center gap-2 border-r border-border bg-panel px-3 text-[12px] text-foreground">
            <span
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
              style={{ backgroundColor: accentColor || "var(--primary)" }}
            />
            <Globe className="size-3.5 shrink-0 opacity-75" />
            <span className="min-w-0 flex-1 truncate">Browser</span>
            <WithTooltip label="Close browser">
              <button
                type="button"
                aria-label="Close browser"
                className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground opacity-75 transition-opacity hover:bg-muted/80 hover:text-foreground hover:opacity-100"
                onClick={onCloseEmpty}
              >
                <X className="size-3" />
              </button>
            </WithTooltip>
          </div>
        ) : (
          tabs.map((tab, index) => {
            const active = tab.id === activeId;
            const topAccent = accentColor
              ? active
                ? accentColor
                : `color-mix(in oklab, ${accentColor} 20%, transparent)`
              : active
                ? "var(--primary)"
                : "transparent";
            const label = tabLabel(tab);
            const hasOthers = tabs.length > 1;
            const hasRight = index < tabs.length - 1;

            return (
              <ContextMenu key={tab.id}>
                <ContextMenuTrigger asChild>
                  <div
                    role="tab"
                    aria-selected={active}
                    title={tab.url === "about:blank" ? label : tab.url}
                    onClick={() => onSelect(tab.id)}
                    onContextMenu={() => {
                      if (tab.inApp && !tab.poppedOut && tab.url !== "about:blank") {
                        void captureTabSnapshot(tab.id, { force: true });
                      }
                    }}
                    onMouseDown={(e) => {
                      // Middle click closes, like any browser.
                      if (e.button === 1) {
                        e.preventDefault();
                        onClose(tab.id);
                      }
                    }}
                    className={cn(
                      "group/btab relative flex min-w-[116px] max-w-[200px] shrink-0 cursor-pointer items-center gap-2 border-r border-border px-3 text-[12px] transition-colors",
                      index === 0 && "border-l-0",
                      active
                        ? "bg-panel text-foreground"
                        : "text-muted-foreground hover:bg-muted/30 hover:text-foreground/90"
                    )}
                  >
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] transition-colors"
                      style={{ backgroundColor: topAccent }}
                    />
                    {tab.loading ? (
                      <Loader2 className="size-3.5 shrink-0 animate-spin opacity-75" />
                    ) : tab.favicon ? (
                      <img
                        src={tab.favicon}
                        alt=""
                        className="size-3.5 shrink-0 rounded-sm"
                        draggable={false}
                      />
                    ) : (
                      <Globe className="size-3.5 shrink-0 opacity-75" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    <WithTooltip label={`Close ${label}`}>
                      <button
                        type="button"
                        aria-label={`Close ${label}`}
                        className={cn(
                          "flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-opacity hover:bg-muted/80 hover:text-foreground",
                          active
                            ? "opacity-75 hover:opacity-100"
                            : "opacity-0 group-hover/btab:opacity-75 hover:!opacity-100"
                        )}
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose(tab.id);
                        }}
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <X className="size-3" />
                      </button>
                    </WithTooltip>
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent className="w-48">
                  <ContextMenuItem onSelect={() => onClose(tab.id)}>
                    Close
                  </ContextMenuItem>
                  <ContextMenuItem disabled={!hasOthers} onSelect={() => closeOthers(tab.id)}>
                    Close Others
                  </ContextMenuItem>
                  <ContextMenuItem disabled={!hasRight} onSelect={() => closeToRight(index)}>
                    Close to the Right
                  </ContextMenuItem>
                  <ContextMenuItem onSelect={closeAll}>
                    Close All
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  {tab.poppedOut ? (
                    <ContextMenuItem onSelect={() => dockTab(tab.id)}>
                      <PanelRightOpen className="size-3.5 opacity-70" />
                      Dock to main window
                    </ContextMenuItem>
                  ) : (
                    <ContextMenuItem onSelect={() => popOutTab(tab.id)}>
                      <AppWindow className="size-3.5 opacity-70" />
                      Open in window
                    </ContextMenuItem>
                  )}
                </ContextMenuContent>
              </ContextMenu>
            );
          })
        )}
      </div>
    </div>
  );
}
