import { useMemo, useRef, useState } from "react";
import { Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { ChatPanel } from "@/features/chat/ChatPanel";
import { useDragResize } from "@/hooks/useDragResize";
import { readDeviceNumber, writeDevice } from "@/lib/deviceStore";
import { projectAccent } from "@/lib/projectColors";
import { focusSession, isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useBotJobs } from "@/queries";
import { useUI } from "@/store/ui";
import { botJobLook, type BotJobData } from "./jobs";

const WIDTH_KEY = "qterm.botWorkerPaneWidth";
const DEFAULT_WIDTH = 460;
const MIN_WIDTH = 320;
const MAX_WIDTH = 960;

function readSavedWidth(): number {
  return readDeviceNumber(WIDTH_KEY, DEFAULT_WIDTH, MIN_WIDTH, MAX_WIDTH);
}

/** A bot's worker, watched beside the bot's chat; resizable from its left edge. */
export function BotWorkerPane({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const name = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.name || "Worker");
  const known = useUI((s) => s.sessions.some((x) => x.id === sessionId));
  const { data: jobsData } = useBotJobs();
  const job = useMemo(
    () => ((jobsData as BotJobData[] | undefined) ?? []).find((j) => j.sessionId === sessionId),
    [jobsData, sessionId]
  );
  const project = useUI((s) =>
    job && !isUnbound(job.projectId ?? "") ? s.projects.find((p) => p.id === job.projectId) : undefined
  );
  const look = job ? botJobLook(job) : null;
  const [width, setWidth] = useState(readSavedWidth);
  const widthRef = useRef(width);
  widthRef.current = width;

  const { onPointerDown: onResizeStart, resizing } = useDragResize({
    axis: "x",
    direction: -1,
    min: MIN_WIDTH,
    max: MAX_WIDTH,
    getValue: () => widthRef.current,
    onChange: setWidth,
    onEnd: (latest) => writeDevice(WIDTH_KEY, String(latest)),
  });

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
      <div className="flex shrink-0 items-start gap-1 border-b border-border/60 py-1.5 pl-4 pr-2">
        <div className="min-w-0 flex-1 py-0.5">
          <div className="truncate text-[12.5px] font-medium" title={job?.title || name}>
            {job?.title || name}
          </div>
          {look ? (
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="shrink-0 font-medium" style={look.color ? { color: look.color } : undefined}>
                {look.label}
              </span>
              {project ? (
                <>
                  <span aria-hidden>·</span>
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: projectAccent(project.color) }}
                  />
                  <span className="truncate">{project.name}</span>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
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
