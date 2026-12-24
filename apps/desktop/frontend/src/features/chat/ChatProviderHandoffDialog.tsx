import { useEffect, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { ChatSwitchBrief } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";

export type PendingProviderSwitch = {
  fromAdapterId: string;
  toAdapterId: string;
  toProviderName: string;
  modelId: string;
  modelLabel: string;
};

type ChatProviderHandoffDialogProps = {
  sessionId: string;
  target: PendingProviderSwitch | null;
  onCancel: () => void;
  onConfirm: (brief: string) => Promise<void>;
};

/**
 * Mid-conversation provider switch dialog: loads the structured conversation
 * hand-off brief so the user can review or refine what carries over to the
 * next provider before switching.
 */
export function ChatProviderHandoffDialog({
  sessionId,
  target,
  onCancel,
  onConfirm,
}: ChatProviderHandoffDialogProps) {
  const [brief, setBrief] = useState("");
  // As it was written for the user; sent back only when they changed it.
  const [written, setWritten] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setBrief("");
      setError(null);
      setSubmitting(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void ChatSwitchBrief(sessionId, target.toAdapterId)
      .then((text) => {
        if (cancelled) return;
        const next = String(text || "").trim();
        setBrief(next);
        setWritten(next);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(String((e as { message?: string })?.message || e || "Could not build context brief."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, target]);

  if (!target) return null;

  const fromName = target.fromAdapterId ? agentLabel(target.fromAdapterId) : "Current agent";
  const toName = target.toProviderName || agentLabel(target.toAdapterId);

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onConfirm(brief.trim() === written ? "" : brief);
    } catch {
      // Toast already surfaced by caller.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !submitting) onCancel();
      }}
    >
      <DialogContent className="max-w-[30rem] p-4" showClose>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[14px]">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-muted/60 px-2 py-0.5 text-[12px] font-medium">
              {target.fromAdapterId ? <AgentIcon agent={target.fromAdapterId} className="size-3.5" /> : null}
              <span>{fromName}</span>
            </span>
            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/12 px-2 py-0.5 text-[12px] font-medium text-foreground">
              <AgentIcon agent={target.toAdapterId} className="size-3.5" />
              <span>{toName}</span>
            </span>
            {target.modelLabel ? (
              <span className="ml-auto truncate text-[11px] font-normal text-muted-foreground">
                {target.modelLabel}
              </span>
            ) : null}
          </DialogTitle>
          <DialogDescription className="text-[12px]">
            Hand off this session’s context to {toName} to continue in the same chat.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            <span>Context handoff brief</span>
            <span className="normal-case font-normal text-muted-foreground/80">Editable</span>
          </div>

          {loading ? (
            <div className="flex h-44 items-center justify-center gap-2 rounded-md border border-border/60 bg-muted/20 text-[12px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              Preparing context handoff…
            </div>
          ) : (
            <textarea
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              disabled={submitting}
              placeholder="Summarize what the next agent should know…"
              className="h-44 w-full resize-none rounded-md border border-border/70 bg-muted/20 p-2.5 font-sans text-[12px] leading-relaxed text-foreground outline-none focus:border-primary/50"
            />
          )}

          {error ? <p className="text-[11.5px] text-destructive">{error}</p> : null}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" size="sm" disabled={submitting} onClick={onCancel}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={loading || submitting}
              onClick={() => void handleConfirm()}
            >
              {submitting ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
              Hand off &amp; switch
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
