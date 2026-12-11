import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { ChatItem } from "./types";

export function ChatToolCard({ item }: { item: ChatItem }) {
  const [open, setOpen] = useState(!!item.streaming || item.status === "error");
  const running = item.status === "running" || item.streaming;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-border/50 bg-muted/15 text-[12.5px]",
        item.status === "error" && "border-destructive/40 bg-destructive/5",
        running && "border-primary/25"
      )}
    >
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/25"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">
          {item.name || "Tool"}
        </span>
        {running ? <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" /> : null}
        <StatusDot status={item.status} />
      </button>
      {open ? (
        <div className="space-y-2 border-t border-border/40 px-3 py-2">
          {item.summary ? <p className="text-muted-foreground">{item.summary}</p> : null}
          {item.result ? (
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-[11px] text-muted-foreground">
              {item.result}
            </pre>
          ) : null}
          {!item.summary && !item.result ? (
            <p className="text-muted-foreground">{running ? "Running…" : "Done"}</p>
          ) : null}
        </div>
      ) : item.summary ? (
        <p className="truncate border-t border-border/40 px-3 py-1.5 text-muted-foreground">{item.summary}</p>
      ) : null}
    </div>
  );
}

function StatusDot({ status }: { status?: string }) {
  const tone =
    status === "error"
      ? "bg-destructive"
      : status === "running"
        ? "bg-sky-500"
        : status === "pending"
          ? "bg-amber-500"
          : "bg-emerald-500/80";
  return <span className={cn("size-1.5 shrink-0 rounded-full", tone)} aria-hidden />;
}
