import { useCallback, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { ChatPanel } from "@/features/chat";
import { beginDragResize, endDragResize } from "@/lib/dragResize";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";

const WIDTH_KEY = "qterm.botWorkerPaneWidth";
const DEFAULT_WIDTH = 460;
const MIN_WIDTH = 320;
const MAX_WIDTH = 960;

function readSavedWidth(): number {
  try {
    const n = Number.parseInt(window.localStorage.getItem(WIDTH_KEY) || "", 10);
    if (Number.isFinite(n)) return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, n));
  } catch {
    // Per-device convenience only.
  }
  return DEFAULT_WIDTH;
}

/** A bot's worker, watched beside the bot's chat; resizable from its left edge. */
export function BotWorkerPane({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const name = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.name || "Worker");
  const known = useUI((s) => s.sessions.some((x) => x.id === sessionId));
  const [width, setWidth] = useState(readSavedWidth);
  const [resizing, setResizing] = useState(false);

  const onResizeStart = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = width;
      let latest = startWidth;
      setResizing(true);
      beginDragResize("col-resize");
      const onMove = (ev: PointerEvent) => {
        latest = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(startWidth + (startX - ev.clientX))));
        setWidth(latest);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setResizing(false);
        endDragResize();
        try {
          window.localStorage.setItem(WIDTH_KEY, String(latest));
        } catch {
          // Per-device convenience only.
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [width]
  );

  return (
    <aside
      className="relative flex h-full shrink-0 flex-col border-l border-border/60 bg-panel"
      style={{ width, maxWidth: "70%" }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize worker"
        onPointerDown={onResizeStart}
        className={cn(
          "absolute left-0 top-0 z-10 h-full w-1 cursor-col-resize transition-colors hover:bg-primary/40",
          resizing && "bg-primary/60"
        )}
      />
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border/60 pl-4 pr-2">
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{name}</span>
        <WithTooltip label="Open in tab">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Open worker in a tab"
            className="size-6 text-muted-foreground"
            onClick={() => {
              onClose();
              void focusSession(sessionId);
            }}
          >
            <Maximize2 className="size-3.5" />
          </Button>
        </WithTooltip>
        <WithTooltip label="Close">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Close worker"
            className="size-6 text-muted-foreground"
            onClick={onClose}
          >
            <X className="size-3.5" />
          </Button>
        </WithTooltip>
      </div>
      <div className="min-h-0 flex-1">
        {known ? (
          <ChatPanel key={sessionId} sessionId={sessionId} paneId={`bot-worker:${sessionId}`} />
        ) : (
          <div className="flex size-full items-center justify-center text-[12px] text-muted-foreground">
            This worker is gone.
          </div>
        )}
      </div>
    </aside>
  );
}
