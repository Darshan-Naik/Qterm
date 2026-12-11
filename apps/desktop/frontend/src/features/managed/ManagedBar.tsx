import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { focusSession } from "@/lib/sessions";
import type { SessionManagerInfo } from "@/features/chat/types";

export function ManagedBar({
  manager,
  note,
  className,
}: {
  manager: SessionManagerInfo;
  note?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-[12.5px] text-muted-foreground",
        className
      )}
    >
      <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        Managed by <span className="font-medium text-foreground">{manager.ownerName}</span>. Ask it
        to change this.
        {note ? ` ${note}` : ""}
      </span>
      {manager.ownerSessionId ? (
        <Button
          variant="outline"
          size="sm"
          className="h-7 max-w-[45%] shrink-0"
          onClick={() => focusSession(manager.ownerSessionId!)}
        >
          <span className="truncate">Open {manager.ownerName}</span>
        </Button>
      ) : null}
    </div>
  );
}
