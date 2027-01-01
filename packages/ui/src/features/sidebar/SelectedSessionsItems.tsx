import { Archive, Trash2 } from "lucide-react";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { archiveSessions } from "@/lib/sessionArchive";
import { requestBulkDelete } from "@/lib/sessionHistoryDelete";
import { clearSelection, selectedSessionCount, selectedSessions } from "@/lib/sessionSelection";
import { useUI } from "@/store/ui";

/** What there is to do with several rows at once, live or archived. */
export function SelectedSessionsItems() {
  const archived = useUI((s) => s.selection.scope === "archived");
  const count = useUI(selectedSessionCount);
  const remove = (withHistory: boolean) => {
    void requestBulkDelete(selectedSessions(), { archived, withHistory }).then(clearSelection);
  };
  return (
    <>
      {archived ? null : (
        <>
          <ContextMenuItem onClick={() => void archiveSessions(selectedSessions()).then(clearSelection)}>
            <Archive className="size-3.5" />
            Archive {count} selected
          </ContextMenuItem>
          <ContextMenuSeparator />
        </>
      )}
      <ContextMenuItem tone="danger" onClick={() => remove(false)}>
        <Trash2 className="size-3.5" />
        Delete {count} selected
      </ContextMenuItem>
      <ContextMenuItem tone="danger" onClick={() => remove(true)}>
        <Trash2 className="size-3.5" />
        Delete {count} selected & history
      </ContextMenuItem>
    </>
  );
}
