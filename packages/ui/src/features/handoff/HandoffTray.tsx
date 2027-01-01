import { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { ArrowRightLeft, Check, Loader2, Plus } from "lucide-react";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { collectOrchestratorSessionIds, useOrchestratorsData } from "@/features/orchestrators/useOrchestrators";
import { cn } from "@/lib/utils";
import { closeHandoffTray } from "@/lib/sessionArchive";
import { focusSession } from "@/lib/sessions";
import { sortSessionsByStart } from "@/lib/sessionTitles";
import { uiStore, useUI, type SessionInfo } from "@/store/ui";
import {
  ConversationBrief,
  DeliverHandoff,
  HandoffToNewSession,
} from "../../../wailsjs/go/main/App";
import { toast } from "sonner";

export function HandoffTray() {
  const sourceId = useUI((s) => s.handoffSourceId);
  return <AnimatePresence>{sourceId ? <HandoffTrayDialog sourceId={sourceId} /> : null}</AnimatePresence>;
}

function HandoffTrayDialog({ sourceId }: { sourceId: string }) {
  const sessions = useUI((s) => s.sessions);
  const sessionAgents = useUI((s) => s.sessionAgents);
  const { orchestrators } = useOrchestratorsData();
  const teamSessions = useMemo(() => collectOrchestratorSessionIds(orchestrators), [orchestrators]);
  const source = sessions.find((s) => s.id === sourceId) || null;
  const [brief, setBrief] = useState("");
  const [briefError, setBriefError] = useState<string | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [targetId, setTargetId] = useState<string>("");

  const targets = useMemo(() => {
    if (!source) return [] as SessionInfo[];
    return sessions.filter(
      (s) =>
        s.id !== source.id &&
        !s.botId &&
        !s.keptBy &&
        !s.botRun?.readOnly &&
        !teamSessions.has(s.id) &&
        (s.kind === "agent" || !!s.adapterId || !!s.agentCli) &&
        (s.projectId || "") === (source.projectId || "")
    );
  }, [sessions, source, teamSessions]);

  useEffect(() => {
    let cancelled = false;
    setLoadingBrief(true);
    setBriefError(null);
    setTargetId("");
    void ConversationBrief(sourceId)
      .then((text) => {
        if (!cancelled) setBrief(String(text || "").trim());
      })
      .catch((e) => {
        if (!cancelled) {
          setBrief("");
          setBriefError(String((e as { message?: string })?.message || e || "Could not build hand off brief."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingBrief(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceId, reloadTick]);

  const empty = !loadingBrief && !brief;

  const onNew = async () => {
    if (!sourceId || busy || empty) return;
    setBusy(true);
    try {
      const dto = await HandoffToNewSession(sourceId);
      const info: SessionInfo = {
        id: dto.id,
        name: dto.name,
        projectId: dto.projectId || "",
        cwd: dto.cwd,
        pinned: dto.pinned,
        createdAt: dto.createdAt,
        kind: dto.kind || "agent",
        view: dto.view === "chat" ? "chat" : "cli",
        adapterId: dto.adapterId,
        parentSessionId: dto.parentSessionId || undefined,
        createdBy: dto.createdBy,
        botId: dto.botId,
        agentCli: dto.agentCli,
      };
      uiStore.set({
        sessions: sortSessionsByStart([
          ...uiStore.get().sessions.filter((s) => s.id !== info.id),
          info,
        ]),
        handoffSourceId: null,
      });
      await focusSession(info.id);
      toast.message("Hand off sent to a new session");
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Hand off failed"));
    } finally {
      setBusy(false);
    }
  };

  const onExisting = async () => {
    if (!sourceId || !targetId || busy || empty) return;
    setBusy(true);
    try {
      await DeliverHandoff(sourceId, targetId);
      closeHandoffTray();
      await focusSession(targetId);
      toast.message("Hand off delivered");
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Hand off failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) closeHandoffTray();
      }}
    >
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightLeft className="size-4 text-muted-foreground" />
            Hand off
          </DialogTitle>
          <DialogDescription>
            {source
              ? `Pass context from "${source.name}" into another agent session.`
              : "Pass conversation context to another session."}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="overflow-hidden rounded-lg border border-border/60 bg-card/40">
            <div className="flex items-center justify-between border-b border-border/40 px-3 py-1.5 text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              <span>Brief preview</span>
              {briefError ? (
                <button
                  type="button"
                  onClick={() => setReloadTick((n) => n + 1)}
                  className="rounded px-1.5 py-0.5 text-meta font-medium normal-case tracking-normal text-foreground transition-colors hover:bg-hover focus-ring"
                >
                  Retry
                </button>
              ) : null}
            </div>
            <ScrollArea className="h-40 px-3 py-2">
              {loadingBrief ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  Building brief…
                </p>
              ) : briefError ? (
                <p className="text-sm text-destructive">{briefError}</p>
              ) : empty ? (
                <p className="text-sm text-muted-foreground">
                  Nothing to hand off yet. Chat or run a command in this session first.
                </p>
              ) : (
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-foreground">
                  {brief}
                </pre>
              )}
            </ScrollArea>
          </div>

          <div className="space-y-1.5" role="radiogroup" aria-label="Destination session">
            <div className="text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              Send to
            </div>
            <button
              type="button"
              role="radio"
              aria-checked={targetId === ""}
              disabled={busy || empty}
              onClick={() => setTargetId("")}
              className={cn(
                "flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors focus-ring",
                targetId === ""
                  ? "border-primary/50 bg-accent text-accent-foreground"
                  : "border-border/60 hover:bg-hover",
                (busy || empty) && "opacity-50"
              )}
            >
              <Plus className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">New session</span>
              {targetId === "" ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
            </button>
            {targets.length > 0 ? (
              <div className="max-h-36 space-y-1 overflow-y-auto">
                {targets.map((t) => {
                  const agent = sessionAgents[t.id] || t.adapterId || t.agentCli || undefined;
                  const picked = targetId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={picked}
                      disabled={busy || empty}
                      onClick={() => setTargetId(t.id)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors focus-ring",
                        picked
                          ? "border-primary/50 bg-accent text-accent-foreground"
                          : "border-border/60 hover:bg-hover",
                        (busy || empty) && "opacity-50"
                      )}
                    >
                      <AgentIcon agent={agent} className="size-3.5 shrink-0" />
                      <span className="min-w-0 flex-1 truncate" title={t.name}>
                        {t.name}
                      </span>
                      {picked ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="px-0.5 text-xs text-muted-foreground">
                No other agent sessions in this project. Use a new session.
              </p>
            )}
          </div>
        </DialogBody>

        <DialogFooter>
          <Button size="sm" type="button" variant="ghost" disabled={busy} onClick={closeHandoffTray}>
            Cancel
          </Button>
          <Button
            size="sm"
            type="button"
            disabled={busy || empty}
            onClick={() => void (targetId ? onExisting() : onNew())}
          >
            {busy ? <Loader2 className="animate-spin" /> : null}
            {targetId ? "Hand off" : "Hand off to new"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
