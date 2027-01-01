import type { ReactNode } from "react";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { TouchMenuButton } from "@/components/ui/touch-menu-button";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import { toggleProjectCollapsed, useUI } from "@/store/ui";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { glideSidebar } from "./glideSidebar";
import { PlaceIcon } from "./PlaceIcon";
import { ROLLUP_LABEL, animForStatus, rollupStatus } from "./sidebarStatus";

/**
 * Over one computer's projects: its icon and name, which fold them, and what can be
 * done with it. Folded, it speaks for the sessions it hides.
 */
export function PlaceHeader({
  machineId,
  foldKey,
  name,
  folded,
  sessionIds,
  menu,
  children,
}: {
  /** Null for this Mac. */
  machineId: string | null;
  foldKey: string;
  name: string;
  folded: boolean;
  sessionIds: readonly string[];
  /** What can be done with it, in the menu of the row. */
  menu: ReactNode;
  /** At the end of the row. */
  children?: ReactNode;
}) {
  const status = useUI((s) => (folded ? rollupStatus(s.paneAnimations, sessionIds, s.sessionStates) : null));
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="group/grp flex h-7 min-w-0 items-center gap-1 pr-1" {...vtKey(`place-${foldKey}`)}>
          <button
            type="button"
            data-nav-row=""
            aria-expanded={!folded}
            className={cn(
              "flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md py-1 pl-2 text-left text-meta font-medium text-muted-foreground/70 hover:text-foreground",
              NAV_ROW_FOCUS
            )}
            onClick={() => glideSidebar(() => toggleProjectCollapsed(foldKey))}
          >
            <PlaceIcon machineId={machineId} folded={folded} />
            <span className="min-w-0 truncate">{name}</span>
          </button>
          {status ? (
            <span title={ROLLUP_LABEL[status]} className="flex size-6 shrink-0 items-center justify-center">
              <AgentStatusOrb state={animForStatus(status)} failed={status === "failed"} size={16} />
            </span>
          ) : null}
          {children}
          <TouchMenuButton label={`Menu for ${name}`} />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-[12rem]">{menu}</ContextMenuContent>
    </ContextMenu>
  );
}
