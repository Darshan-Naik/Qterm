import { useCallback, useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { BotJobForSession, SetBotRunAccess } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { Button } from "@/components/ui/button";
import { botActions } from "@/features/bots/botActions";
import type { BotJobData } from "@/features/bots/jobs";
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
  const [job, setJob] = useState<BotJobData | null>(null);
  const [busy, setBusy] = useState(false);
  const isBotRun = useUI(
    (s) => !!sessionId && !!s.sessions.find((x) => x.id === sessionId)?.botRun?.readOnly
  );
  const showOpenOwner = useUI(
    (s) =>
      !!manager.ownerSessionId &&
      s.focusedSessionId !== manager.ownerSessionId &&
      s.sessions.some((x) => x.id === manager.ownerSessionId)
  );

  useEffect(() => {
    if (!sessionId || manager.kind !== "bot") {
      setJob(null);
      return;
    }
    let cancelled = false;
    const refresh = () => {
      void BotJobForSession(sessionId)
        .then((next) => {
          if (cancelled) return;
          const found = next as BotJobData | null;
          setJob(found?.id ? found : null);
        })
        .catch(() => {
          if (!cancelled) setJob(null);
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
    if (busy || (!job && !isBotRun)) return;
    setBusy(true);
    try {
      if (isBotRun && sessionId) {
        await SetBotRunAccess(sessionId, false);
        invalidateBots();
        return;
      }
      await botActions.takeOverJob(job!, manager.ownerName);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not take over"));
    } finally {
      setBusy(false);
    }
  }, [job, isBotRun, sessionId, manager.ownerName, busy]);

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
      {job || isBotRun ? (
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={busy}
          onClick={() => void takeOver()}
        >
          {busy ? "Taking over…" : "Take over"}
        </Button>
      ) : null}
      {showOpenOwner ? (
        <Button
          variant="outline"
          size="sm"
          className="max-w-[45%] shrink-0"
          onClick={() => focusSession(manager.ownerSessionId!)}
        >
          <span className="truncate">Open {manager.ownerName}</span>
        </Button>
      ) : null}
    </div>
  );
}
