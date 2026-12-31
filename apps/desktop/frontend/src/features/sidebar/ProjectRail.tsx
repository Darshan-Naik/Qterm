import { useMemo, useRef } from "react";
import { Plus } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { useUI } from "@/store/ui";
import { cn } from "@/lib/utils";
import { useTransitionedList } from "@/lib/viewTransition";
import { DEFAULT_SCOPE } from "@/lib/sessions";
import { addProjectFolder } from "@/lib/menuActions";
import { ProjectRailResizeHandle } from "./ProjectRailResizeHandle";
import { ProjectRailTile } from "./ProjectRailTile";
import { railShowsNames } from "./projectRailModel";
import { useCurrentRailProject } from "./useCurrentRailProject";

/** One-project layout: a project switcher down the sidebar's edge. */
export function ProjectRail() {
  const currentId = useCurrentRailProject();
  const projects = useUI((s) => s.projects);
  const width = useUI((s) => s.projectRailWidth);
  const showName = railShowsNames(width);
  const listRef = useRef<HTMLDivElement>(null);
  const order = useMemo(() => projects.map((p) => p.id).join("|"), [projects]);
  const shown = useTransitionedList(projects, order, true, listRef);

  return (
    <nav
      aria-label="Projects"
      className="relative flex h-full shrink-0 flex-col border-r border-border/50 bg-sidebar titlebar-no-drag"
      style={{ width }}
    >
      <div
        ref={listRef}
        className={cn(
          "flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain py-2",
          showName ? "px-2" : "items-center px-1.5"
        )}
      >
        <ProjectRailTile
          id={DEFAULT_SCOPE}
          name="Home"
          isHome
          active={currentId === DEFAULT_SCOPE}
          showName={showName}
        />
        {shown.map((p) => (
          <ProjectRailTile
            key={p.id}
            id={p.id}
            name={p.name}
            color={p.color}
            active={currentId === p.id}
            showName={showName}
          />
        ))}
        <WithTooltip label="Add project" side="right">
          <button
            type="button"
            aria-label="Add project"
            onClick={() => void addProjectFolder()}
            className={cn(
              "mt-0.5 flex h-9 w-full shrink-0 cursor-pointer items-center rounded-[10px] text-muted-foreground transition-colors hover:bg-hover hover:text-foreground",
              showName ? "gap-2 px-1 text-sm" : "justify-center"
            )}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-dashed border-border">
              <Plus className="size-3.5" />
            </span>
            {showName ? <span className="truncate">Add project</span> : null}
          </button>
        </WithTooltip>
      </div>
      <ProjectRailResizeHandle />
    </nav>
  );
}
