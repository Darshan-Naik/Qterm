import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { ExtensionBoundary } from "./ExtensionBoundary";
import { ExtensionFrame } from "./ExtensionFrame";
import { toggleBlockFolded, useBlockFolded } from "./foldedBlocks";
import type { ShownSidebarView } from "./sidebarViews";

const DEFAULT_HEIGHT = 160;
const MIN_HEIGHT = 40;
const MAX_HEIGHT = 420;

/** A page pinned above or below a sidebar's own content, under a title that folds it away. */
export function ExtensionSidebarBlock({ shown, params }: { shown: ShownSidebarView; params: Record<string, unknown> }) {
  const { key, extension, view } = shown;
  const folded = useBlockFolded(key);
  const [height, setHeight] = useState(view.height ?? DEFAULT_HEIGHT);
  return (
    <div data-extension-section={key} className="shrink-0 border-b border-border/50 px-2 pb-1 last:border-b-0">
      <button
        type="button"
        onClick={() => toggleBlockFolded(key)}
        aria-expanded={!folded}
        className="flex w-full select-none items-center gap-1 px-1 pb-0.5 pt-1.5 text-left text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/70 transition-colors hover:text-muted-foreground"
      >
        <ChevronRight className={cn("size-2.5 shrink-0 transition-transform", !folded && "rotate-90")} />
        <span className="truncate">{view.title}</span>
      </button>
      {folded ? null : (
        <div className="overflow-hidden rounded-md" style={{ height: view.height ?? height }}>
          <ExtensionBoundary extensionId={extension.id}>
            <ExtensionFrame
              extensionId={extension.id}
              entry={view.entry}
              kind="sidebar"
              viewId={view.id}
              title={view.title}
              params={params}
              // Only a block that didn't fix its height follows its page.
              onHeight={
                view.height ? undefined : (next) => setHeight(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, next)))
              }
            />
          </ExtensionBoundary>
        </div>
      )}
    </div>
  );
}
