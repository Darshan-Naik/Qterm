import { memo } from "react";
import { ArchiveRestore, Trash2 } from "lucide-react";
import { TouchMenuButton } from "@/components/ui/touch-menu-button";
import { formatTime } from "@/lib/formatTime";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { deleteArchivedSession, unarchiveSession } from "@/lib/sessionArchive";
import { selectOnClick, startSelectionAt } from "@/lib/sessionSelection";
import { cn } from "@/lib/utils";
import { useUI, type SessionInfo } from "@/store/ui";
import { AgentIcon } from "./AgentIcon";
import { openRowMenu, useRowMenuOpen } from "./rowMenu";
import { rowLook } from "./rowLook";
import { useSidebarNow } from "./SidebarFilter";
import { formatAge } from "./sidebarStatus";

const ACTION =
  "flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-hover hover:text-foreground";

/** One archived session: its name and last-activity time, restore and delete on hover. */
export const ArchivedSessionRow = memo(function ArchivedSessionRow({ session }: { session: SessionInfo }) {
  const { id } = session;
  const now = useSidebarNow();
  const activity = useUI((s) => s.sessionActivityAt[id] || 0);
  const selected = useUI((s) => s.selection.scope === "archived" && s.selection.ids.includes(id));
  const menuOpen = useRowMenuOpen("archived", id);
  const at = activity || Date.parse(session.createdAt ?? "") || 0;
  const age = formatAge(at, now);
  return (
    <div
      data-archived-row={id}
      className={cn("group/arch relative flex items-center rounded-md", rowLook({ selected, menuOpen }))}
      onContextMenu={(e) => openRowMenu(e, "archived", id)}
    >
      <button
        type="button"
        data-nav-row=""
        title={session.name}
        onClick={(e) => {
          if (selectOnClick(e, "archived", id)) return;
          startSelectionAt("archived", id);
          void unarchiveSession(id);
        }}
        className={cn("flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-1.5 pointer-coarse:min-h-10 text-left group-hover/arch:pr-14", NAV_ROW_FOCUS)}
      >
        <AgentIcon agent={session.adapterId || session.agentCli || undefined} className="size-3 shrink-0 opacity-70" />
        <span className="min-w-0 flex-1 truncate">{session.name}</span>
        {age ? (
          <span
            className="shrink-0 text-micro tabular-nums text-muted-foreground/70 group-hover/arch:hidden"
            title={`Last active ${formatTime(at, now)}`}
          >
            {age}
          </span>
        ) : null}
      </button>
      <div className="absolute right-2 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 group-hover/arch:flex">
        <button
          type="button"
          tabIndex={-1}
          title="Restore"
          aria-label={`Restore ${session.name}`}
          className={ACTION}
          onClick={() => void unarchiveSession(id)}
        >
          <ArchiveRestore className="size-3" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          title="Delete"
          aria-label={`Delete ${session.name}`}
          className={cn(ACTION, "hover:text-destructive")}
          onClick={() => void deleteArchivedSession(id)}
        >
          <Trash2 className="size-3" />
        </button>
      </div>
      <TouchMenuButton label={`Menu for ${session.name}`} />
    </div>
  );
});
