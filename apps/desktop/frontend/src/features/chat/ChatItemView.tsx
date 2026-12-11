import { cn } from "@/lib/utils";
import type { ChatItem } from "./types";

export function ChatItemView({ item }: { item: ChatItem }) {
  if (item.kind === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl bg-primary/15 px-3.5 py-2 text-[13px] leading-relaxed text-foreground">
          <p className="whitespace-pre-wrap break-words">{item.text}</p>
          {item.durationMs ? (
            <p className="mt-1 text-[11px] text-muted-foreground">{formatMs(item.durationMs)}</p>
          ) : null}
        </div>
      </div>
    );
  }
  if (item.kind === "assistant" || item.kind === "thinking") {
    return (
      <div className="max-w-[92%] text-[13px] leading-relaxed text-foreground">
        {item.kind === "thinking" ? (
          <p className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">Thinking</p>
        ) : null}
        <p className="whitespace-pre-wrap break-words text-foreground/90">{item.text}</p>
      </div>
    );
  }
  if (item.kind === "tool") {
    return (
      <div
        className={cn(
          "rounded-lg border border-border/50 bg-muted/20 px-3 py-2 text-[12.5px]",
          item.status === "error" && "border-destructive/40"
        )}
      >
        <div className="font-medium text-foreground">
          {item.name || "Tool"}
          {item.status === "running" ? (
            <span className="ml-2 text-muted-foreground">running</span>
          ) : null}
        </div>
        {item.summary ? <p className="mt-0.5 text-muted-foreground">{item.summary}</p> : null}
        {item.result ? (
          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap text-[11px] text-muted-foreground">
            {item.result}
          </pre>
        ) : null}
      </div>
    );
  }
  if (item.kind === "error") {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive">
        {item.text}
      </div>
    );
  }
  return (
    <div className="text-[12px] text-muted-foreground">{item.text}</div>
  );
}

function formatMs(ms: number) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}
