import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { requestBulkDelete } from "@/lib/sessionHistoryDelete";
import { cn } from "@/lib/utils";
import type { SessionInfo } from "@/store/ui";

const DESTRUCTIVE = "text-destructive focus:bg-destructive/10 focus:text-destructive";

/**
 * The bin on an archive heading: empties that archive (one project's, or the
 * whole of it), with or without the agents' own records. Both ask first.
 */
export function ArchiveDeleteAllMenu({
  sessions,
  scope,
  className,
}: {
  sessions: readonly SessionInfo[];
  /** The project these are all from; left out for the whole archive. */
  scope?: string;
  className?: string;
}) {
  if (sessions.length === 0) return null;
  const label = scope ? `Delete all archived in ${scope}` : "Delete all archived";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={label}
          title={label}
          className={cn("size-5 shrink-0 text-muted-foreground hover:text-destructive", className)}
          onClick={(e) => e.stopPropagation()}
        >
          <Trash2 className="size-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuItem
          className={DESTRUCTIVE}
          onClick={() => void requestBulkDelete(sessions, { archived: true, withHistory: false, scope })}
        >
          <Trash2 className="size-3.5 opacity-70" />
          Delete all…
        </DropdownMenuItem>
        <DropdownMenuItem
          className={DESTRUCTIVE}
          onClick={() => void requestBulkDelete(sessions, { archived: true, withHistory: true, scope })}
        >
          <Trash2 className="size-3.5 opacity-70" />
          Delete all & history…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
