import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { CHEVRON_TURN } from "@/lib/motion";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import type { SessionInfo } from "@/store/ui";
import { ExtensionIcon, useAppExtensions } from "@/features/extensions";
import { glideSidebar } from "./glideSidebar";
import { SessionTree } from "./SessionTree";
import type { SessionNode } from "./groupProjectSessions";

/**
 * One extension's background runs in a project, folded under one row so
 * they never crowd the user's own sessions. They archive themselves once
 * their turn is done.
 */
export function ExtensionRunsRow({
  extensionId,
  sessions,
  openIds,
  vtId,
}: {
  extensionId: string;
  sessions: SessionInfo[];
  openIds: ReadonlySet<string>;
  /** Tells this row from the same extension's in another project. */
  vtId: string;
}) {
  const extensions = useAppExtensions();
  const ext = extensions.find((e) => e.id === extensionId);
  const [open, setOpen] = useState(false);
  const roots = useMemo<SessionNode[]>(
    () => sessions.map((session) => ({ session, children: [] })),
    [sessions]
  );
  const name = ext?.name || extensionId;
  return (
    <div className="mt-0.5 min-w-0">
      <button
        type="button"
        aria-expanded={open}
        data-nav-row=""
        className={cn(
          "group/ext flex h-7 w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 text-sm text-muted-foreground transition-colors hover:bg-hover hover:text-foreground",
          NAV_ROW_FOCUS
        )}
        onClick={() => glideSidebar(() => setOpen((v) => !v))}
        {...vtKey(`ext-${vtId}`)}
      >
        <ChevronRight className={cn("size-3 shrink-0", CHEVRON_TURN, open && "rotate-90")} />
        <ExtensionIcon extensionId={extensionId} className="size-3.5" />
        <span className="min-w-0 flex-1 truncate text-left">{name}</span>
        <span className="shrink-0 text-meta tabular-nums opacity-65">{sessions.length}</span>
      </button>
      {open ? (
        <div className="pl-3">
          <SessionTree roots={roots} openIds={openIds} />
        </div>
      ) : null}
    </div>
  );
}
