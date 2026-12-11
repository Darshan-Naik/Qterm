import { useMemo, useState } from "react";
import { Archive, ChevronRight, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { WithTooltip } from "@/components/ui/tooltip";
import {
  deleteArchivedSession,
  emptyArchivedSessions,
  unarchiveSession,
} from "@/lib/sessionArchive";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { SIDEBAR_STICKY_SEAL } from "./sidebarLayout";

export function ArchivedSessionsSection() {
  const archived = useUI((s) => s.archivedSessions);
  const projects = useUI((s) => s.projects);
  const [open, setOpen] = useState(false);

  const rows = useMemo(() => {
    return archived.map((s) => {
      const project = projects.find((p) => p.id === s.projectId);
      return { session: s, projectName: project?.name || (s.projectId ? "Project" : "Home") };
    });
  }, [archived, projects]);

  if (!rows.length) return null;

  return (
    <div className="mt-4">
      <Collapsible open={open} onOpenChange={setOpen}>
        <div
          className={cn(
            "sticky top-0 z-20 -mx-3 flex items-center bg-sidebar px-3",
            SIDEBAR_STICKY_SEAL
          )}
        >
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-1 py-1.5 text-left text-[12px] text-muted-foreground hover:bg-sidebar-accent/35 hover:text-sidebar-foreground"
            onClick={() => setOpen((v) => !v)}
          >
            <ChevronRight
              className={cn("size-3.5 shrink-0 opacity-70 transition-transform", open && "rotate-90")}
            />
            <Archive className="size-3.5 shrink-0 opacity-70" />
            <span className="min-w-0 flex-1 truncate px-1">Archived</span>
            <span className="tabular-nums opacity-70">{rows.length}</span>
          </button>
          {rows.length > 0 ? (
            <WithTooltip label="Empty archive">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7 shrink-0 text-muted-foreground"
                onClick={(e) => {
                  e.stopPropagation();
                  void emptyArchivedSessions();
                }}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </WithTooltip>
          ) : null}
        </div>
        <CollapsibleContent>
          <div className="mt-0.5 space-y-0.5 pb-1">
            {rows.map(({ session, projectName }) => (
              <div
                key={session.id}
                className="group flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] text-muted-foreground hover:bg-sidebar-accent/35 hover:text-sidebar-foreground"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate leading-snug">{session.name}</div>
                  <div className="truncate text-[11px] opacity-70">{projectName}</div>
                </div>
                <WithTooltip label="Restore">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7 shrink-0 opacity-0 group-hover:opacity-100"
                    onClick={() => void unarchiveSession(session.id)}
                  >
                    <RotateCcw className="size-3.5" />
                  </Button>
                </WithTooltip>
                <WithTooltip label="Delete forever">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7 shrink-0 text-destructive opacity-0 group-hover:opacity-100"
                    onClick={() => void deleteArchivedSession(session.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </WithTooltip>
              </div>
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
