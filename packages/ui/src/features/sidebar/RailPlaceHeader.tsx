import { ChevronRight, Laptop, Server } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { MachineMark } from "@/features/machines";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import { toggleProjectCollapsed, useUI } from "@/store/ui";
import { AgentStatusOrb } from "./AgentStatusOrb";
import type { ProjectSection } from "./projectBuckets";
import { ROLLUP_LABEL, animForStatus, rollupStatus } from "./sidebarStatus";
import { glideSidebar } from "./glideSidebar";

/** Over one computer's tiles in the rail: folds them, and then speaks for the sessions it hides. */
export function RailPlaceHeader({
  section,
  folded,
  sessionIds,
  showName,
}: {
  section: ProjectSection;
  folded: boolean;
  sessionIds: readonly string[];
  showName: boolean;
}) {
  const status = useUI((s) => (folded ? rollupStatus(s.paneAnimations, sessionIds, s.sessionStates) : null));
  const Icon = section.machine ? Server : Laptop;
  const label = status ? `${section.name} · ${ROLLUP_LABEL[status]}` : section.name;
  const orb = status ? <AgentStatusOrb state={animForStatus(status)} failed={status === "failed"} size={14} /> : null;
  return (
    <WithTooltip label={label} side="right">
      <button
        type="button"
        aria-expanded={!folded}
        aria-label={label}
        {...vtKey(`rail-place-${section.key}`)}
        onClick={() => glideSidebar(() => toggleProjectCollapsed(section.key))}
        className={cn(
          "focus-ring relative flex h-6 w-full min-w-0 shrink-0 cursor-pointer items-center gap-1.5 rounded-md text-meta font-medium uppercase tracking-[0.08em] text-muted-foreground/80 transition-colors hover:text-foreground",
          showName ? "px-1" : "justify-center",
          // Icons alone don't say where one computer ends.
          section.machine && "mt-1.5 before:absolute before:inset-x-1 before:-top-1.5 before:h-px before:bg-border/60"
        )}
      >
        {showName ? (
          <>
            <ChevronRight
              aria-hidden
              className={cn("size-3 shrink-0 transition-[rotate] duration-(--motion-quick) ease-snappy", !folded && "rotate-90")}
            />
            {section.machine ? <MachineMark machineId={section.machine} /> : null}
            <span className="min-w-0 flex-1 truncate text-left">{section.name}</span>
            {orb}
          </>
        ) : (
          <>
            {orb ?? <Icon aria-hidden className={cn("size-3.5 shrink-0", folded && "opacity-60")} />}
            {section.machine ? (
              <span className="absolute right-1.5 top-1 flex">
                <MachineMark machineId={section.machine} />
              </span>
            ) : null}
          </>
        )}
      </button>
    </WithTooltip>
  );
}
