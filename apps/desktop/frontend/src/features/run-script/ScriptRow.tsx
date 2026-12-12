import type { ReactNode } from "react";
import { Pin, PinOff, Square } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const ACTION_CLASS =
  "inline-flex size-5 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-background/60 hover:text-foreground group-hover:opacity-100 group-focus:opacity-100";

/** One script in the Run script menu: run on click, pin and stop beside it. */
export function ScriptRow({
  label,
  detail,
  icon,
  running,
  pinned,
  onRun,
  onTogglePin,
  onStop,
}: {
  label: string;
  detail?: string;
  icon: ReactNode;
  running?: boolean;
  pinned?: boolean;
  onRun: () => void;
  onTogglePin?: () => void;
  onStop?: () => void;
}) {
  const stopEvent = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <DropdownMenuItem className="group py-1" onSelect={onRun}>
      <span className="flex size-3.5 shrink-0 items-center justify-center">
        {running ? (
          <span aria-hidden className="size-1.5 rounded-full bg-[var(--color-status-running)]" />
        ) : (
          icon
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate">{label}</span>
        {detail ? (
          <span className="truncate font-mono text-[10px] text-muted-foreground/80">{detail}</span>
        ) : null}
      </span>
      {running && onStop ? (
        <button
          type="button"
          aria-label={`Stop ${label}`}
          className={cn(ACTION_CLASS, "opacity-100 hover:text-destructive")}
          onPointerDown={stopEvent}
          onClick={(e) => {
            stopEvent(e);
            onStop();
          }}
        >
          <Square className="size-3" />
        </button>
      ) : null}
      {onTogglePin ? (
        <button
          type="button"
          aria-label={pinned ? `Unpin ${label}` : `Pin ${label}`}
          className={cn(ACTION_CLASS, pinned && "opacity-100")}
          onPointerDown={stopEvent}
          onClick={(e) => {
            stopEvent(e);
            onTogglePin();
          }}
        >
          {pinned ? <PinOff className="size-3" /> : <Pin className="size-3" />}
        </button>
      ) : null}
    </DropdownMenuItem>
  );
}
