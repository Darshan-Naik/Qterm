import { useCallback, useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { BotJobForSession, SetBotRunAccess, TakeOverBotJob } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { focusSession } from "@/lib/sessions";
import { invalidateBots } from "@/queries";
import { useUI } from "@/store/ui";
import type { SessionManagerInfo } from "@/features/chat/types";

export function ManagedBar({
  manager,
  sessionId,
  note,
  className,
}: {
  manager: SessionManagerInfo;
  sessionId?: string;
  note?: string;
  className?: string;
}) {
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isBotRun = useUI(
    (s) => !!sessionId && !!s.sessions.find((x) => x.id === sessionId)?.botRun?.readOnly
  );

  useEffect(() => {
    if (!sessionId || manager.kind !== "bot") {
      setJobId(null);
      return;
    }
    let cancelled = false;
    const refresh = () => {
      void BotJobForSession(sessionId)
        .then((job) => {
          if (cancelled) return;
          const id = (job as { id?: string } | null)?.id;
          setJobId(id || null);
        })
        .catch(() => {
          if (!cancelled) setJobId(null);
        });
    };
    refresh();
    // Jobs end, get taken over or cleared while this bar is open.
    const offBots = EventsOn("bots:changed", refresh);
    const offOrchestrators = EventsOn("orchestrators:changed", refresh);
    return () => {
      cancelled = true;
      offBots?.();
      offOrchestrators?.();
    };
  }, [sessionId, manager.kind]);

  const takeOver = useCallback(async () => {
    if (busy || (!jobId && !isBotRun)) return;
    setBusy(true);
    try {
      if (isBotRun && sessionId) {
        await SetBotRunAccess(sessionId, false);
        invalidateBots();
        return;
      }
      const sid = await TakeOverBotJob(jobId!);
      if (sid) focusSession(sid);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not take over"));
    } finally {
      setBusy(false);
    }
  }, [jobId, isBotRun, sessionId, busy]);

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-sm text-muted-foreground",
        className
      )}
    >
      <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        Managed by <span className="font-medium text-foreground">{manager.ownerName}</span>. Ask it
        to change this.
        {note ? ` ${note}` : ""}
      </span>
      {jobId || isBotRun ? (
        <Button
          variant="outline"
          size="sm"
          className="h-7 shrink-0"
          disabled={busy}
          onClick={() => void takeOver()}
        >
          {busy ? "Taking over…" : "Take over"}
        </Button>
      ) : null}
      {manager.ownerSessionId ? (
        <Button
          variant="outline"
          size="sm"
          className="h-7 max-w-[45%] shrink-0"
          onClick={() => focusSession(manager.ownerSessionId!)}
        >
          <span className="truncate">Open {manager.ownerName}</span>
        </Button>
      ) : null}
    </div>
  );
}
