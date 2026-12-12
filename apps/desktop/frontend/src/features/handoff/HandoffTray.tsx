import { useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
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
  if (!sourceId) return null;
  return <HandoffTrayDialog sourceId={sourceId} />;
}

function HandoffTrayDialog({ sourceId }: { sourceId: string }) {
  const sessions = useUI((s) => s.sessions);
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
        (s.kind === "agent" || !!s.adapterId || !!s.agentCli) &&
        (s.projectId || "") === (source.projectId || "")
    );
  }, [sessions, source]);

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
        parentSessionId: dto.parentSessionId || sourceId,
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
      <DialogContent className="max-w-[28rem] p-4" showClose>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightLeft className="size-4 opacity-70" />
            Hand off
          </DialogTitle>
          <DialogDescription>
            {source
              ? `Pass context from “${source.name}” into another agent session.`
              : "Pass conversation context to another session."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 pt-1">
          <div className="rounded-md border border-border/60 bg-muted/20">
            <div className="flex items-center justify-between border-b border-border/50 px-3 py-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
              <span>Brief preview</span>
              {briefError ? (
                <button
                  type="button"
                  onClick={() => setReloadTick((n) => n + 1)}
                  className="text-[11px] normal-case text-foreground underline-offset-2 hover:underline"
                >
                  Retry
                </button>
              ) : null}
            </div>
            <ScrollArea className="h-40 px-3 py-2">
              {loadingBrief ? (
                <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  Building brief…
                </p>
              ) : briefError ? (
                <p className="text-[12.5px] text-destructive">{briefError}</p>
              ) : empty ? (
                <p className="text-[12.5px] text-muted-foreground">
                  Nothing to hand off yet. Chat or run a command in this session first.
                </p>
              ) : (
                <pre className="whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-foreground/90">
                  {brief}
                </pre>
              )}
            </ScrollArea>
          </div>

          <div className="space-y-1.5">
            <div className="text-[12px] text-muted-foreground">Send to</div>
            <button
              type="button"
              disabled={busy || empty}
              onClick={() => setTargetId("")}
              className={cn(
                "flex w-full items-center rounded-md border px-3 py-2 text-left text-[13px]",
                targetId === ""
                  ? "border-primary/50 bg-accent/40"
                  : "border-border/60 hover:bg-accent/30",
                (busy || empty) && "opacity-50"
              )}
            >
              New session
            </button>
            {targets.length ? (
              <div className="max-h-36 space-y-1 overflow-y-auto">
                {targets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    disabled={busy || empty}
                    onClick={() => setTargetId(t.id)}
                    className={cn(
                      "flex w-full items-center rounded-md border px-3 py-2 text-left text-[13px]",
                      targetId === t.id
                        ? "border-primary/50 bg-accent/40"
                        : "border-border/60 hover:bg-accent/30",
                      (busy || empty) && "opacity-50"
                    )}
                  >
                    <span className="truncate">{t.name}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="px-0.5 text-[12px] text-muted-foreground">
                No other agent sessions in this project. Use a new session.
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" disabled={busy} onClick={closeHandoffTray}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy || empty}
              onClick={() => void (targetId ? onExisting() : onNew())}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              {targetId ? "Hand off" : "Hand off to new"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
