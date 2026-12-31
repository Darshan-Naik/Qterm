import { AppWindow, Globe, Layers, Loader2, PanelRightOpen, X, XCircle, ChevronsRight } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { TabFrame } from "@/features/panes/TabFrame";
import { dockTab, popOutTab } from "./actions";
import { tabLabel } from "./address";
import { captureTabSnapshot } from "./snapshot";
import type { BrowserTab } from "./types";

type BrowserTabItemProps = {
  tab: BrowserTab;
  front: boolean;
  first: boolean;
  color: string | undefined;
  /** There are others, and some of them to its right. */
  others: boolean;
  toRight: boolean;
  onSelect: () => void;
  onClose: () => void;
  onCloseOthers: () => void;
  onCloseToRight: () => void;
  onCloseAll: () => void;
};

/** A page's tab: its icon, title and a cross, with what else can be done in its menu. */
export function BrowserTabItem({
  tab,
  front,
  first,
  color,
  others,
  toRight,
  onSelect,
  onClose,
  onCloseOthers,
  onCloseToRight,
  onCloseAll,
}: BrowserTabItemProps) {
  const label = tabLabel(tab);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <TabFrame
          front={front}
          lit={front}
          first={first}
          color={color}
          title={tab.agent ? `${label} · the agent is working here` : tab.url === "about:blank" ? label : tab.url}
          style={{ minWidth: 116 }}
          onSelect={onSelect}
          onMiddleClick={onClose}
          onContextMenu={() => {
            if (tab.inApp && !tab.poppedOut && tab.url !== "about:blank") {
              void captureTabSnapshot(tab.id, { force: true });
            }
          }}
        >
          {tab.loading ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin" />
          ) : tab.favicon ? (
            <img src={tab.favicon} alt="" className="size-3.5 shrink-0 rounded-sm" draggable={false} />
          ) : (
            <Globe className="size-3.5 shrink-0" />
          )}
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {tab.agent ? <span className="size-1.5 shrink-0 rounded-full bg-status-running" /> : null}
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Close ${label}`}
            title="Close tab"
            className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring"
            // Pressing it must not pick the tab.
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          >
            <X className="size-3" />
          </button>
        </TabFrame>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onSelect={onClose}>
          <X className="size-3.5" />
          Close
        </ContextMenuItem>
        <ContextMenuItem disabled={!others} onSelect={onCloseOthers}>
          <XCircle className="size-3.5" />
          Close others
        </ContextMenuItem>
        <ContextMenuItem disabled={!toRight} onSelect={onCloseToRight}>
          <ChevronsRight className="size-3.5" />
          Close to the right
        </ContextMenuItem>
        <ContextMenuItem onSelect={onCloseAll}>
          <Layers className="size-3.5" />
          Close all
        </ContextMenuItem>
        <ContextMenuSeparator />
        {tab.poppedOut ? (
          <ContextMenuItem onSelect={() => dockTab(tab.id)}>
            <PanelRightOpen className="size-3.5" />
            Bring back to panel
          </ContextMenuItem>
        ) : (
          <ContextMenuItem onSelect={() => popOutTab(tab.id)}>
            <AppWindow className="size-3.5" />
            Open in new window
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
