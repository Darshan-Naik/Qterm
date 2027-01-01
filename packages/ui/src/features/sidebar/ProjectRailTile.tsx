import { useMemo } from "react";
import { Home } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { useUI } from "@/store/ui";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import { goToProject } from "@/lib/goToProject";
import { inkOf, projectAccent } from "@/lib/projectColors";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { isProjectDragClick, startProjectDrag, useProjectDragging, useProjectDropMark } from "./projectDrag";
import { useProjectSessions } from "./projectSessions";
import { openRowMenu } from "./rowMenu";
import { projectInitials } from "./projectRailModel";
import { ROLLUP_LABEL, animForStatus, rollupStatus, statusCounts } from "./sidebarStatus";
import { useSlidingHighlight } from "./useSlidingHighlight";

const COUNT_TONES = ["text-status-waiting", "text-status-running", "text-status-success"];
const COUNT_WORDS = ["waiting", "working", "done"];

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
  const highlightRef = useSlidingHighlight<HTMLSpanElement>(active);
  const label = status ? `${name} · ${ROLLUP_LABEL[status]}` : name;

  return (
    <WithTooltip label={label} side="right">
      <button
        type="button"
        aria-label={label}
        aria-current={active ? "true" : undefined}
        data-project-row={isHome ? undefined : id}
        {...vtKey(`tile-${id}`)}
        onContextMenu={(e) => openRowMenu(e, "project", id)}
        onPointerDown={(e) => {
          if (!isHome) startProjectDrag(e, id);
        }}
        onClick={() => {
          if (isProjectDragClick()) return;
          void goToProject(id);
        }}
        className={cn(
          "group/tile focus-ring relative flex w-full min-w-0 shrink-0 cursor-pointer items-center gap-2 rounded-[10px] text-left transition-colors",
          showName ? "h-10 px-1.5" : "h-9 justify-center",
          !active && "hover:bg-hover",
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
          ref={highlightRef}
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 rounded-[inherit] bg-muted/70 transition-transform",
            !active && "opacity-0"
          )}
        />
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
          <span className="relative flex min-w-0 flex-1 flex-col gap-1">
            <span
              className={cn(
                "truncate text-sm leading-none",
                active ? "font-medium text-foreground" : "text-foreground/75"
              )}
            >
              {name}
            </span>
            <TileNews ids={ids} />
          </span>
        ) : null}
      </button>
    </WithTooltip>
  );
}

/** Under a tile's name: what is going on in the project, else how many sessions it has. */
function TileNews({ ids }: { ids: readonly string[] }) {
  // A string, so the tile is drawn again only when a count changes.
  const counts = useUI((s) => statusCounts(s.paneAnimations, ids).join()).split(",").map(Number);
  if (counts.every((n) => n === 0)) {
    return (
      <span className="truncate text-meta leading-none text-muted-foreground">
        {ids.length === 0 ? "No sessions" : ids.length === 1 ? "1 session" : `${ids.length} sessions`}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 text-meta leading-none tabular-nums">
      {counts.map((n, i) =>
        n > 0 ? (
          <span key={COUNT_WORDS[i]} className={cn("flex items-center gap-1", COUNT_TONES[i])} title={`${n} ${COUNT_WORDS[i]}`}>
            <span aria-hidden className="size-1.5 rounded-full bg-current" />
            {n}
          </span>
        ) : null
      )}
    </span>
  );
}
