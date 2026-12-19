import { SquarePen } from "lucide-react";

/** The New tab's label in a pane's tab strip. */
export function NewChatTabTitle() {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left text-xs leading-4">
      <SquarePen className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">New</span>
    </span>
  );
}
