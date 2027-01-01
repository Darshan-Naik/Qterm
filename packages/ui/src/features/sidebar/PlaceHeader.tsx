import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import { toggleProjectCollapsed, useUI } from "@/store/ui";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { glideSidebar } from "./glideSidebar";
import { ROLLUP_LABEL, animForStatus, rollupStatus } from "./sidebarStatus";

/**
 * Over one computer's projects: its name, which folds them, and what can be
 * done with it. Folded, it speaks for the sessions it hides.
 */
export function PlaceHeader({
  foldKey,
  name,
  folded,
  sessionIds,
  mark,
  children,
}: {
  foldKey: string;
  name: string;
  folded: boolean;
  sessionIds: readonly string[];
  /** How the app stands with it, before the name. */
  mark?: ReactNode;
  /** Its actions. */
  children?: ReactNode;
}) {
  const status = useUI((s) => (folded ? rollupStatus(s.paneAnimations, sessionIds, s.sessionStates) : null));
  return (
    <div className="group/grp flex h-7 min-w-0 items-center gap-1 pr-2.5" {...vtKey(`place-${foldKey}`)}>
      <button
        type="button"
        data-nav-row=""
        aria-expanded={!folded}
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md py-1 pl-1.5 text-left text-meta font-medium uppercase tracking-[0.08em] text-muted-foreground/70 hover:text-foreground",
          NAV_ROW_FOCUS
        )}
        onClick={() => glideSidebar(() => toggleProjectCollapsed(foldKey))}
      >
        <ChevronRight
          aria-hidden
          className={cn("size-3 shrink-0 transition-[rotate] duration-(--motion-quick) ease-snappy", !folded && "rotate-90")}
        />
        {mark}
        <span className="min-w-0 truncate">{name}</span>
      </button>
      {status ? (
        <span title={ROLLUP_LABEL[status]} className="flex shrink-0">
          <AgentStatusOrb state={animForStatus(status)} failed={status === "failed"} size={16} />
        </span>
      ) : null}
      {children}
    </div>
  );
}
