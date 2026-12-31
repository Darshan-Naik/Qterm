import { useEffect, useRef } from "react";
import { Globe, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { cn } from "@/lib/utils";
import { closeTab } from "./actions";
import { BrowserTabItem } from "./BrowserTabItem";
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

/** The browser's tabs, flush with the workspace's and looking like them. */
export function BrowserTabStrip({
  tabs,
  activeId,
  accentColor,
  undocked,
  onSelect,
  onClose,
  onCloseEmpty,
}: BrowserTabStripProps) {
  const strip = useRef<HTMLDivElement>(null);
  const color = accentColor ?? "var(--primary)";

  // One just opened may be past the edge of a full strip.
  useEffect(() => {
    strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, tabs.length]);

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
      {tabs.length === 0 ? (
        <div className="flex min-w-0 flex-1 items-center gap-2 px-3 text-xs titlebar-no-drag">
          <Globe className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">Browser</span>
          <IconButton label="Close browser" onClick={onCloseEmpty}>
            <X />
          </IconButton>
        </div>
      ) : (
        <div
          ref={strip}
          role="tablist"
          aria-label="Browser tabs"
          className="flex min-w-0 flex-1 items-stretch overflow-x-auto titlebar-no-drag [scrollbar-width:none]"
        >
          {tabs.map((tab, i) => (
            <BrowserTabItem
              key={tab.id}
              tab={tab}
              front={tab.id === activeId}
              first={i === 0}
              color={color}
              others={tabs.length > 1}
              toRight={i < tabs.length - 1}
              onSelect={() => onSelect(tab.id)}
              onClose={() => onClose(tab.id)}
              onCloseOthers={() => tabs.forEach((t) => t.id !== tab.id && closeTab(t.id))}
              onCloseToRight={() => tabs.slice(i + 1).forEach((t) => closeTab(t.id))}
              onCloseAll={closeAll}
            />
          ))}
        </div>
      )}
    </div>
  );
}
