import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChatItem } from "./types";

export function ChatPermissionCard({
  item,
  disabled,
  onRespond,
}: {
  item: ChatItem;
  disabled?: boolean;
  onRespond?: (approved: boolean) => void;
}) {
  const pending = item.status === "pending";

  return (
    <div className="rounded-lg border border-amber-500/35 bg-amber-500/8 px-3 py-2.5 text-[12.5px]">
      <div className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-medium text-foreground">{item.text || "Needs approval"}</p>
          {item.summary ? <p className="text-muted-foreground">{item.summary}</p> : null}
          {item.name ? <p className="text-[11px] text-muted-foreground">Tool: {item.name}</p> : null}
          {!pending ? (
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
              {item.status === "approved" ? "Approved" : "Denied"}
            </p>
          ) : null}
        </div>
      </div>
      {pending && onRespond ? (
        <div className="mt-2.5 flex items-center justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7"
            disabled={disabled}
            onClick={() => onRespond(false)}
          >
            Deny
          </Button>
          <Button type="button" size="sm" className="h-7" disabled={disabled} onClick={() => onRespond(true)}>
            Allow
          </Button>
        </div>
      ) : null}
    </div>
  );
}
