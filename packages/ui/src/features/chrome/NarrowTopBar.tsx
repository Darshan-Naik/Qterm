import { Plus, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { isNewChatTab, openNewChat } from "@/features/new-chat/newChatTab";
import { PaneContextMenu } from "@/features/panes";
import { UpdateButton } from "@/features/updates";
import { leaveTab } from "@/lib/panes";
import { projectAccent } from "@/lib/projectColors";
import { isWorkspaceTab } from "@/lib/workspaceTabs";
import { useUI } from "@/store/ui";
import { ContextBreadcrumb } from "./ContextBreadcrumb";
import { NarrowMenu } from "./NarrowMenu";
import { PlaceLine } from "./PlaceLine";
import { SidebarButton } from "./SidebarButton";
import { useWorkspacePlace } from "./useWorkspacePlace";

/**
 * The title bar where there is room for one pane (lib/narrow): the sessions, what
 * is in front and how it is doing, a new one, and a menu with the rest. There is no
 * strip of tabs, so a file or a diff is left from here.
 */
export function NarrowTopBar() {
  const place = useWorkspacePlace();
  const { session, project, bot } = place;
  const paneId = useUI((s) => s.focusedPaneId);
  const front = useUI((s) => s.focusedSessionId);
  const visiting = !!front && (isWorkspaceTab(front) || isNewChatTab(front));
  const accent = bot?.color ?? (project?.color ? projectAccent(project.color) : null);

  const title = (
    // All of it opens the menu of the name, not only the words.
    <div className="relative flex h-full min-w-0 flex-1 flex-col items-start justify-center [&_button]:after:absolute [&_button]:after:inset-0">
      <ContextBreadcrumb place={{ ...place, segments: place.segments.slice(-1) }} />
      <PlaceLine place={place} />
    </div>
  );

  return (
    <header
      data-region="titlebar"
      className="relative flex h-full items-center gap-0.5 border-b border-border/60 bg-titlebar px-1.5 select-none"
    >
      {accent ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-85"
          style={{ background: `linear-gradient(to right, transparent, ${accent} 12%, ${accent} 88%, transparent)` }}
        />
      ) : null}
      <SidebarButton />
      {session && paneId ? (
        <PaneContextMenu paneId={paneId} sessionId={session.id}>
          {title}
        </PaneContextMenu>
      ) : (
        title
      )}
      <UpdateButton />
      {visiting && paneId ? (
        <IconButton label="Close" size="md" onClick={() => void leaveTab(paneId, front)}>
          <X />
        </IconButton>
      ) : (
        <IconButton label="New session" size="md" onClick={openNewChat}>
          <Plus />
        </IconButton>
      )}
      <NarrowMenu />
    </header>
  );
}
