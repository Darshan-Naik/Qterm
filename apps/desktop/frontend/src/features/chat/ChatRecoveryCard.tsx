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
  const pending = item.status === "pending" || !item.status;
  const actions = item.actions?.length
    ? item.actions
    : [
        { id: "retry", label: "Retry" },
        { id: "continue", label: "Continue" },
        { id: "rewind", label: "Rewind" },
        { id: "dismiss", label: "Dismiss" },
      ];

  return (
    <div className="rounded-lg border border-border/50 bg-muted/10 px-3 py-2.5 text-[12.5px]">
      <p className="font-medium text-foreground">{item.name || "Recover"}</p>
      {item.text ? <p className="mt-1 text-muted-foreground">{item.text}</p> : null}
      {pending ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {actions.map((a) => (
            <Button
              key={a.id}
              type="button"
              size="sm"
              variant={a.id === "retry" || a.id === "continue" ? "default" : "outline"}
              className="h-7 px-2.5 text-[11px]"
              disabled={disabled}
              onClick={() => onAction?.(a.id)}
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
