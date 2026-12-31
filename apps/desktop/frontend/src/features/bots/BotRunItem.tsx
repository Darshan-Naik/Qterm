import { CircleStop, UserRoundCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { botActions } from "./botActions";
import { BotRunMark } from "./BotRunMark";
import { BotRunPlace } from "./BotRunPlace";
import type { BotRun } from "./runs";
import { useBotRunLook } from "./useBotRuns";

const ACTION =
  "inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-hover hover:text-foreground focus-ring focus-visible:opacity-100 group-hover/run:opacity-100";

/** What a bot runs in a project, as a line among its jobs: how it stands, what it is, and where. */
export function BotRunItem({ run }: { run: BotRun }) {
  const look = useBotRunLook(run);
  return (
    <li className="group/run flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-hover">
      <button
        type="button"
        onClick={() => botActions.openRun(run)}
        title={run.name}
        className="flex min-h-6 min-w-0 flex-1 items-center gap-2 rounded text-left text-xs focus-ring"
      >
        <BotRunMark run={run} look={look} />
        <span className="min-w-0 truncate">{run.name}</span>
        <span
          className={cn("shrink-0 text-meta", !look.color && "text-muted-foreground")}
          style={look.color ? { color: look.color } : undefined}
        >
          {look.label}
        </span>
        <BotRunPlace run={run} />
      </button>
      {look.live ? (
        <button type="button" aria-label="Stop" title="Stop" className={ACTION} onClick={() => void botActions.stopRun(run.sessionId)}>
          <CircleStop className="size-3.5" />
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Take over"
        title="Take over"
        className={ACTION}
        onClick={() => void botActions.setRunAccess(run.sessionId, false)}
      >
        <UserRoundCheck className="size-3.5" />
      </button>
    </li>
  );
}
