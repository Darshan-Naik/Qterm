import { ArchiveRestore, Trash2 } from "lucide-react";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { deleteArchivedSession, unarchiveSession } from "@/lib/sessionArchive";
import { requestDeleteWithHistory, useHasAgentHistory } from "@/lib/sessionHistoryDelete";
import { useUI, type SessionInfo } from "@/store/ui";
import { SelectedSessionsItems } from "./SelectedSessionsItems";
import { SharedRowMenu } from "./SharedRowMenu";

function ArchivedItems({ session }: { session: SessionInfo }) {
  const hasHistory = useHasAgentHistory(session);
  return (
    <>
      <ContextMenuItem onClick={() => void unarchiveSession(session.id)}>
        <ArchiveRestore className="size-3.5" />
        Restore
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem tone="danger" onClick={() => void deleteArchivedSession(session.id)}>
        <Trash2 className="size-3.5" />
        Delete session
      </ContextMenuItem>
      {hasHistory ? (
        <ContextMenuItem tone="danger" onClick={() => void requestDeleteWithHistory(session)}>
          <Trash2 className="size-3.5" />
          Delete session & history
        </ContextMenuItem>
      ) : null}
    </>
  );
}

/** The menu of the archived rows: about the row, or everything selected when it is part of that. */
export function ArchivedListMenu() {
  const sessions = useUI((s) => s.archivedSessions);
  const selection = useUI((s) => s.selection);
  return (
    <SharedRowMenu kind="archived" gone={(id) => !sessions.some((s) => s.id === id)}>
      {(id) => {
        const session = sessions.find((s) => s.id === id);
        if (!session) return null;
        const several = selection.scope === "archived" && selection.ids.length > 1 && selection.ids.includes(id);
        return several ? <SelectedSessionsItems /> : <ArchivedItems session={session} />;
      }}
    </SharedRowMenu>
  );
}
