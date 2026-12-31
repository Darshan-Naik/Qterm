import { useMemo } from "react";
import { Home } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { useUI } from "@/store/ui";
import { cn } from "@/lib/utils";
import { goToProject } from "@/lib/goToProject";
import { inkOf, projectAccent } from "@/lib/projectColors";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { isProjectDragClick, startProjectDrag, useProjectDragging, useProjectDropMark } from "./projectDrag";
import { useProjectSessions } from "./projectSessions";
import { openRowMenu } from "./rowMenu";
import { projectInitials } from "./projectRailModel";
import { ROLLUP_LABEL, animForStatus, rollupStatus } from "./sidebarStatus";

/**
 * One project in the switcher rail: its colour and initials, an orb when
 * anything in it is live or waiting, its name beside it when the rail is wide.
 * Drags to reorder like a project row.
 */
export function ProjectRailTile({
  id,
  name,
  color,
  isHome = false,
  active,
  showName,
}: {
  id: string;
  name: string;
  color?: string;
  isHome?: boolean;
  active: boolean;
  showName: boolean;
}) {
  const sessions = useProjectSessions(id);
  const ids = useMemo(() => sessions.map((s) => s.id), [sessions]);
  const status = useUI((s) => rollupStatus(s.paneAnimations, ids, s.sessionStates));
  const dropMark = useProjectDropMark(id);
  const dragging = useProjectDragging(id);
  const accent = projectAccent(color);
  const label = status ? `${name} · ${ROLLUP_LABEL[status]}` : name;

  return (
    <WithTooltip label={label} side="right">
      <button
        type="button"
        aria-label={label}
        aria-current={active ? "true" : undefined}
        data-project-row={isHome ? undefined : id}
        onContextMenu={(e) => openRowMenu(e, "project", id)}
        onPointerDown={(e) => {
          if (!isHome) startProjectDrag(e, id);
        }}
        onClick={() => {
          if (isProjectDragClick()) return;
          void goToProject(id);
        }}
        className={cn(
          "group/tile focus-ring relative flex h-9 w-full min-w-0 shrink-0 cursor-pointer items-center gap-2 rounded-[10px] text-left transition-colors",
          showName ? "px-1" : "justify-center",
          active ? "bg-muted/70" : "hover:bg-hover",
          dragging && "opacity-50"
        )}
      >
        {dropMark ? (
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-x-1 z-20 h-0.5 rounded-full bg-primary",
              dropMark === "before" ? "-top-1" : "-bottom-1"
            )}
          />
        ) : null}
        <span
          className={cn(
            "relative flex size-7 shrink-0 items-center justify-center rounded-lg text-meta font-semibold tracking-wide",
            active ? "text-foreground" : "text-foreground/70"
          )}
          style={
            isHome
              ? undefined
              : { backgroundColor: `color-mix(in srgb, ${accent} 22%, transparent)`, color: inkOf(accent) }
          }
        >
          {isHome ? <Home className="size-3.5 text-muted-foreground" aria-hidden /> : projectInitials(name)}
          {status ? (
            <span className="absolute -right-1 -top-1 flex items-center justify-center rounded-full bg-sidebar p-px">
              <AgentStatusOrb state={animForStatus(status)} failed={status === "failed"} size={12} />
            </span>
          ) : null}
        </span>
        {showName ? (
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              active ? "font-medium text-foreground" : "text-foreground/75"
            )}
          >
            {name}
          </span>
        ) : null}
      </button>
    </WithTooltip>
  );
}
