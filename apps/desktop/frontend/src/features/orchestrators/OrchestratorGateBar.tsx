import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { ResolveOrchestratorGate } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineMarkdown } from "@/components/markdown/InlineMarkdown";
import { firstMarkdownLine, stripInlineMarkdown } from "@/lib/inlineMarkdown";
import { cn } from "@/lib/utils";

type Gate = {
  id: string;
  checkpoint: string;
  summary: string;
  sessionId?: string;
};

/** Approval gate: horizontal wrapping bar in the team view, compact card in the sidebar. */
export function OrchestratorGateBar({
  gate,
  memberLabel,
  onResolved,
  layout = "compact",
  className,
}: {
  gate: Gate;
  memberLabel?: string;
  onResolved: () => void;
  layout?: "compact" | "bar";
  className?: string;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const summary = firstMarkdownLine(gate.summary);
  const summaryTitle = stripInlineMarkdown(gate.summary) || undefined;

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

  if (layout === "bar") {
    return (
      <div
        className={cn(
          "flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-status-waiting/35 bg-status-waiting/[0.09] px-3.5 py-2.5",
          className
        )}
      >
        <div className="flex min-w-[200px] flex-1 items-center gap-3">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-status-waiting/45 bg-status-waiting/[0.18]">
            <TriangleAlert className="size-3.5 text-status-waiting" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 truncate text-xs font-semibold text-foreground">
                {memberLabel ? `${memberLabel} is asking to proceed` : "Approval needed"}
              </span>
              <span className="shrink-0 whitespace-nowrap rounded bg-secondary px-1.5 py-[1px] font-mono text-tiny text-muted-foreground">
                {gate.checkpoint}
              </span>
            </div>
            {summary ? (
              <p className="truncate text-meta text-muted-foreground" title={summaryTitle}>
                <InlineMarkdown text={summary} />
              </p>
            ) : null}
          </div>
        </div>
        <div className="ml-auto flex max-w-full flex-wrap items-center gap-2">
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a note (optional)"
            aria-label="Note to the team"
            className="h-7 w-44 min-w-[130px] flex-1 text-xs sm:w-52 sm:flex-none"
          />
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void decide("rejected")}
            className="shrink-0"
          >
            Reject
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={() => void decide("approved")}
            className="shrink-0"
          >
            Approve
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "space-y-1.5 rounded-lg border border-status-waiting/35 bg-status-waiting/[0.09] px-2.5 py-2",
        className
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-foreground">
          {memberLabel ? `${memberLabel} is asking to proceed` : "Approval needed"}
        </p>
        <p className="truncate text-meta text-muted-foreground" title={summaryTitle}>
          <span className="font-mono text-micro opacity-80">{gate.checkpoint}</span>
          {summary ? (
            <>
              {" · "}
              <InlineMarkdown text={summary} />
            </>
          ) : null}
        </p>
      </div>
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional)"
        aria-label="Note to the team"
        className="h-7 text-meta"
      />
      <div className="flex items-center justify-end gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void decide("rejected")}
        >
          Reject
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={() => void decide("approved")}
        >
          Approve
        </Button>
      </div>
    </div>
  );
}
