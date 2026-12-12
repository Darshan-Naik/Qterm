import { Globe, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { cn } from "@/lib/utils";
import { tabLabel } from "./address";
import type { BrowserTab } from "./types";

type BrowserTabStripProps = {
  tabs: BrowserTab[];
  activeId: string | null;
  undocked: boolean;
  onSelect: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onNew: () => void;
  trailing: React.ReactNode;
};

/** Tabs with icon and title, a new-tab button, and the panel's own controls. */
export function BrowserTabStrip({
  tabs,
  activeId,
  undocked,
  onSelect,
  onClose,
  onNew,
  trailing,
}: BrowserTabStripProps) {
  return (
    <div
      className={cn(
        "flex h-9 shrink-0 items-center gap-0.5 border-b border-border/50 pr-1",
        undocked ? "titlebar-drag" : "pl-1.5 titlebar-no-drag"
      )}
      style={undocked ? { paddingLeft: "var(--traffic-inset)" } : undefined}
      onDoubleClick={undocked ? handleTitlebarDoubleClick : undefined}
    >
      <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto titlebar-no-drag [scrollbar-width:none]">
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          return (
            <div
              key={tab.id}
              className={cn(
                "group flex h-7 min-w-[5.5rem] max-w-[11rem] flex-1 items-center gap-1.5 rounded-md pl-2 pr-0.5 text-[11.5px]",
                active
                  ? "bg-accent/70 text-foreground"
                  : "text-muted-foreground hover:bg-accent/40 hover:text-foreground"
              )}
              onMouseDown={(e) => {
                // Middle click closes, like any browser.
                if (e.button === 1) {
                  e.preventDefault();
                  onClose(tab.id);
                }
              }}
            >
              {tab.loading ? (
                <Loader2 className="size-3 shrink-0 animate-spin opacity-70" />
              ) : tab.favicon ? (
                <img src={tab.favicon} alt="" className="size-3 shrink-0 rounded-sm" draggable={false} />
              ) : (
                <Globe className="size-3 shrink-0 opacity-60" />
              )}
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left"
                title={tab.url}
                onClick={() => onSelect(tab.id)}
              >
                {tabLabel(tab)}
              </button>
              <button
                type="button"
                aria-label={`Close ${tabLabel(tab)}`}
                className={cn(
                  "shrink-0 rounded p-0.5 hover:bg-background/80",
                  active ? "opacity-70" : "opacity-0 group-hover:opacity-70 focus-visible:opacity-100"
                )}
                onClick={() => onClose(tab.id)}
              >
                <X className="size-3" />
              </button>
            </div>
          );
        })}
        <WithTooltip label="New tab">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0 text-muted-foreground"
            aria-label="New tab"
            onClick={onNew}
          >
            <Plus className="size-3.5" />
          </Button>
        </WithTooltip>
      </div>
      <div className="flex shrink-0 items-center titlebar-no-drag">{trailing}</div>
    </div>
  );
}
