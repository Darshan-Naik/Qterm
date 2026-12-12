import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { ChatItem } from "./types";

/** Ask-before-change confirmation from side chat promote. */
export function ChatFormCard({
  item,
  disabled,
  onRespond,
}: {
  item: ChatItem;
  disabled?: boolean;
  onRespond?: (approved: boolean) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const pending = item.status === "pending" || !item.status;

  const respond = (approved: boolean) => {
    if (submitting || disabled || !onRespond) return;
    setSubmitting(true);
    onRespond(approved);
  };

  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 text-[12.5px]">
      <p className="font-medium text-foreground">{item.name || "Confirm change"}</p>
      {item.text ? <p className="mt-1 break-words text-muted-foreground">{item.text}</p> : null}
      {item.summary ? (
        <p className="mt-2 break-words rounded-md bg-background/60 px-2.5 py-2 font-mono text-[11.5px] text-foreground/90">
          {item.summary}
        </p>
      ) : null}
      {item.code && item.code !== item.summary ? (
        <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-md bg-background/60 px-2.5 py-2 font-mono text-[11px] text-muted-foreground">
          {item.code}
        </pre>
      ) : null}
      {pending ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            className="h-7 px-2.5 text-[11px]"
            disabled={disabled || submitting}
            onClick={() => respond(true)}
          >
            Apply
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-[11px]"
            disabled={disabled || submitting}
            onClick={() => respond(false)}
          >
            Keep as lookup
          </Button>
        </div>
      ) : (
        <p className="mt-1.5 text-[11px] capitalize text-muted-foreground">{item.status}</p>
      )}
    </div>
  );
}
