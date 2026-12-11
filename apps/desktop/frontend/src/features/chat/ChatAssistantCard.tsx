import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChatItem } from "./types";

export function ChatAssistantCard({ item }: { item: ChatItem }) {
  const thinking = item.kind === "thinking";
  const streaming = !!item.streaming || item.status === "running";

  return (
    <div className={cn("max-w-[92%] text-[13px] leading-relaxed text-foreground", thinking && "opacity-90")}>
      {thinking ? (
        <div className="mb-1 flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
          {streaming ? <Loader2 className="size-3 animate-spin" /> : null}
          <span>{streaming ? "Thinking" : "Thought"}</span>
        </div>
      ) : null}
      <p className="whitespace-pre-wrap break-words text-foreground/90">{item.text}</p>
      {streaming && !thinking ? (
        <span className="mt-1 inline-block size-1.5 animate-pulse rounded-full bg-foreground/50" aria-hidden />
      ) : null}
    </div>
  );
}
