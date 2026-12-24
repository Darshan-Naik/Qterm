import { useState } from "react";
import { toast } from "sonner";
import { ResolveOrchestratorGate } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { InlineMarkdown } from "@/components/markdown/InlineMarkdown";
import { firstMarkdownLine, stripInlineMarkdown } from "@/lib/inlineMarkdown";
import { cn } from "@/lib/utils";

type Gate = {
  id: string;
  checkpoint: string;
  summary: string;
  sessionId?: string;
};

/** Quiet approval strip for a gated orchestrator. */
export function OrchestratorGateBar({
  gate,
  memberLabel,
  onResolved,
  className,
}: {
  gate: Gate;
  memberLabel?: string;
  onResolved: () => void;
  className?: string;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const summary = firstMarkdownLine(gate.summary);

  const decide = async (decision: "approved" | "rejected") => {
    if (busy) return;
    setBusy(true);
    try {
      await ResolveOrchestratorGate({
        gateId: gate.id,
        decision,
        note: note.trim() || undefined,
      });
      onResolved();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not resolve gate"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        "space-y-1.5 rounded-md border border-amber-500/30 bg-amber-500/[0.07] px-2 py-1.5",
        className
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-[11.5px] font-medium text-foreground">
          {memberLabel ? `${memberLabel} is asking to proceed` : "Approval needed"}
        </p>
        <p className="truncate text-[10.5px] text-muted-foreground" title={stripInlineMarkdown(summary) || undefined}>
          <span className="font-mono text-[10px] opacity-80">{gate.checkpoint}</span>
          {summary ? (
            <>
              {" · "}
              <InlineMarkdown text={summary} />
            </>
          ) : null}
        </p>
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional)"
        aria-label="Note to the team"
        className="h-7 w-full rounded border border-input bg-background px-2 text-[11px] outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
      <div className="flex items-center justify-end gap-1.5">
        <Button
          variant="outline"
          size="sm"
          className="h-7 px-2 text-[11px]"
          disabled={busy}
          onClick={() => void decide("rejected")}
        >
          Reject
        </Button>
        <Button
          size="sm"
          className="h-7 px-2 text-[11px]"
          disabled={busy}
          onClick={() => void decide("approved")}
        >
          Approve
        </Button>
      </div>
    </div>
  );
}
