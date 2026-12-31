import { SquarePen } from "lucide-react";
import { useNewChatKind } from "./newChatDraft";
import { NEW_CHAT_TITLES } from "./newChatMemory";

/** The New tab's label in a pane's tab strip: what it is about to start. */
export function NewChatTabTitle() {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left text-xs leading-4">
      <SquarePen className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{NEW_CHAT_TITLES[useNewChatKind()]}</span>
    </span>
  );
}
