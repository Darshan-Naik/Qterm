import { useState } from "react";
import { cn } from "@/lib/utils";
import type { ChatItem } from "./types";
import { useChatTimeline } from "./chatTimelineContext";

export function ChatNextStepCard({ item }: { item: ChatItem }) {
  const { disabled, onSendReply } = useChatTimeline();
  const [chosen, setChosen] = useState<string | null>(null);
  const recap = (item.summary || "").trim();
  const ask = (item.text || "").trim();
  const actions = Array.isArray(item.actions) ? item.actions.filter((a) => a.label.trim()) : [];
  const canReply = !disabled && !!onSendReply && chosen === null;

  return (
    <div className="rounded-lg border border-border/60 bg-muted/15 px-3.5 py-2.5 text-[12.5px]">
      <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
        {item.name || "Next step"}
      </p>
      {recap ? <p className="mt-1 leading-relaxed text-muted-foreground">{recap}</p> : null}
      {ask ? <p className={cn("font-medium text-foreground/95", recap ? "mt-1.5" : "mt-1")}>{ask}</p> : null}
      {actions.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {actions.map((action, idx) => {
            const picked = chosen === action.label;
            return (
              <button
                key={action.id || action.label}
                type="button"
                disabled={!canReply}
                onClick={() => {
                  if (!canReply || !onSendReply) return;
                  setChosen(action.label);
                  onSendReply(action.label);
                }}
                className={cn(
                  "cursor-pointer rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors disabled:cursor-default disabled:opacity-60",
                  idx === 0
                    ? "border-primary/40 bg-primary/15 text-foreground hover:bg-primary/25"
                    : "border-border/70 bg-background/60 text-foreground/90 hover:bg-muted/60",
                  picked && "border-primary bg-primary/20 text-foreground"
                )}
              >
                {action.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
