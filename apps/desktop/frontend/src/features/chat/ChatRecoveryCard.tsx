import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { ChatItem } from "./types";

export function ChatRecoveryCard({
  item,
  disabled,
  onAction,
}: {
  item: ChatItem;
  disabled?: boolean;
  onAction?: (actionId: string) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const pending = item.status === "pending" || !item.status;
  const actions = item.actions?.length
    ? item.actions
    : [
        { id: "retry", label: "Retry" },
        { id: "continue", label: "Continue" },
        { id: "rewind", label: "Rewind" },
        { id: "dismiss", label: "Dismiss" },
      ];

  const trigger = (actionId: string) => {
    if (submitting || disabled || !onAction) return;
    setSubmitting(true);
    onAction(actionId);
  };

  return (
    <div className="rounded-xl border border-border/60 bg-card/70 px-3.5 py-2.5 text-[12.5px]">
      <p className="font-medium text-foreground">{item.name || "Recover"}</p>
      {item.text ? <p className="mt-1 break-words text-muted-foreground">{item.text}</p> : null}
      {pending ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {actions.map((a) => (
            <Button
              key={a.id}
              type="button"
              size="sm"
              variant={a.id === "retry" || a.id === "continue" ? "default" : "outline"}
              className="h-7 px-2.5 text-[11px]"
              disabled={disabled || submitting}
              onClick={() => trigger(a.id)}
            >
              {a.label}
            </Button>
          ))}
        </div>
      ) : (
        <p className="mt-1.5 text-[11px] capitalize text-muted-foreground">{item.status}</p>
      )}
    </div>
  );
}
