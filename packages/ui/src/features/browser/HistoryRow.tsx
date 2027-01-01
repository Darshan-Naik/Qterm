import { Clock, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";
import { displayUrl } from "./address";
import { forgetVisit } from "./history";
import type { BrowserHistoryEntry } from "./types";

type HistoryRowProps = {
  row: BrowserHistoryEntry;
  /** The one the arrows are on. */
  picked?: boolean;
  onOpen: (url: string) => void;
};

/** A page visited, to go back to or take off the list. */
export function HistoryRow({ row, picked = false, onOpen }: HistoryRowProps) {
  const address = displayUrl(row.url);
  return (
    <li
      className={cn("group/visit flex items-center gap-1 rounded-md pr-1", picked ? "bg-accent" : "hover:bg-hover")}
      // The address box keeps the keyboard, so its list doesn't close under the click.
      onMouseDown={(e) => e.preventDefault()}
    >
      <button
        type="button"
        title={row.url}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left focus-ring-inset"
        onClick={() => onOpen(row.url)}
      >
        <Clock className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 shrink truncate text-xs">{row.title || address}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-meta text-muted-foreground">{address}</span>
      </button>
      <IconButton
        label="Remove from history"
        className="opacity-0 focus-visible:opacity-100 group-hover/visit:opacity-100"
        onClick={() => forgetVisit(row.url)}
      >
        <X />
      </IconButton>
    </li>
  );
}
