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
import { projectAccent } from "@/lib/projectColors";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { useReportSidebarHit, useSidebarNow, useSidebarQuery } from "./SidebarFilter";
import { formatSessionAge, textMatchesQuery } from "./sidebarQuery";

/** Collapsible archived sessions dock pinned to the bottom of the left sidebar. */
export function ArchivedSessionsSection() {
  const archived = useUI((s) => s.archivedSessions);
  const projects = useUI((s) => s.projects);
  const query = useSidebarQuery();
  const now = useSidebarNow();
  const [open, setOpen] = useState(false);

  const rows = useMemo(() => {
    return archived.map((s) => {
      const project = projects.find((p) => p.id === s.projectId);
      return {
        session: s,
        projectName: project?.name || (s.projectId ? "Project" : "Home"),
        color: project?.color ? projectAccent(project.color) : undefined,
      };
    });
  }, [archived, projects]);

  const visible = useMemo(
    () =>
      query
        ? rows.filter(
            (row) => textMatchesQuery(row.session.name, query) || textMatchesQuery(row.projectName, query)
          )
        : rows,
    [rows, query]
  );
  useReportSidebarHit("archive", !query || visible.length > 0);

  if (!query && !rows.length) return null;
  if (query && !visible.length) return null;

  return (
    <div className="shrink-0 border-t border-border/60 bg-sidebar px-2 py-1">
      <Collapsible open={!!query || open} onOpenChange={setOpen}>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[12px] text-muted-foreground transition-colors hover:bg-sidebar-accent/45 hover:text-sidebar-foreground"
            onClick={() => setOpen((v) => !v)}
          >
            <ChevronRight
              className={cn(
                "size-3.5 shrink-0 opacity-70 transition-transform",
                (!!query || open) && "rotate-90"
              )}
            />
            <Archive className="size-3.5 shrink-0 opacity-70" />
            <span className="min-w-0 flex-1 truncate">Archived</span>
            <span className="tabular-nums text-[11px] opacity-65">{visible.length}</span>
          </button>
          {visible.length > 0 ? (
            <WithTooltip label="Empty archive">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Empty archive"
                className="size-6 shrink-0 text-muted-foreground hover:text-destructive"
                onClick={(e) => {
                  e.stopPropagation();
                  void emptyArchivedSessions();
                }}
              >
                <Trash2 className="size-3" />
              </Button>
            </WithTooltip>
          ) : null}
        </div>
        <CollapsibleContent>
          <div className="mt-1 max-h-[38vh] space-y-0.5 overflow-y-auto pb-1">
            {visible.map(({ session, projectName, color }) => {
              const age = formatSessionAge(session.createdAt, now);
              return (
                <div
                  key={session.id}
                  className="group flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-muted-foreground hover:bg-sidebar-accent/40 hover:text-sidebar-foreground"
                >
                  <span
                    className="size-2 shrink-0 rounded-[2px]"
                    style={{ backgroundColor: color || "var(--muted-foreground)", opacity: color ? 0.85 : 0.35 }}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <div className="min-w-0 flex-1 truncate leading-snug">{session.name}</div>
                      {age ? (
                        <span className="shrink-0 text-[10.5px] tabular-nums opacity-55" title={`Started ${age}`}>
                          {age}
                        </span>
                      ) : null}
                    </div>
                    <div className="truncate text-[10.5px] opacity-60">{projectName}</div>
                  </div>
                  <WithTooltip label="Restore">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-6 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                      aria-label="Restore session"
                      onClick={() => void unarchiveSession(session.id)}
                    >
                      <RotateCcw className="size-3" />
                    </Button>
                  </WithTooltip>
                  <WithTooltip label="Delete forever">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-6 shrink-0 text-destructive opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                      aria-label="Delete session forever"
                      onClick={() => void deleteArchivedSession(session.id)}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </WithTooltip>
                </div>
              );
            })}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
