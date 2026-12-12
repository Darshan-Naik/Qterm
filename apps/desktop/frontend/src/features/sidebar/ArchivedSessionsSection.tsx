import { useMemo, useState } from "react";
import { Archive, ChevronRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { WithTooltip } from "@/components/ui/tooltip";
import { emptyArchivedSessions } from "@/lib/sessionArchive";
import { projectAccent } from "@/lib/projectColors";
import { cn } from "@/lib/utils";
import { useUI, type SessionInfo } from "@/store/ui";
import { ArchivedSessionRow } from "./ArchivedSessionRow";
import { useReportSidebarHit, useSidebarQuery } from "./SidebarFilter";
import { textMatchesQuery } from "./sidebarQuery";

type ArchiveGroup = { key: string; name: string; color?: string; sessions: SessionInfo[] };

/** Archived sessions docked under the tree, grouped by project in sidebar order. */
export function ArchivedSessionsSection() {
  const archived = useUI((s) => s.archivedSessions);
  const projects = useUI((s) => s.projects);
  const query = useSidebarQuery();
  const [open, setOpen] = useState(false);

  const groups = useMemo(() => {
    const byProject = new Map<string, SessionInfo[]>();
    for (const s of archived) {
      const project = projects.find((p) => p.id === s.projectId);
      if (
        query &&
        !textMatchesQuery(s.name, query) &&
        !textMatchesQuery(project?.name || (s.projectId ? "Project" : "Home"), query)
      ) {
        continue;
      }
      const key = project ? project.id : "";
      const list = byProject.get(key) || [];
      list.push(s);
      byProject.set(key, list);
    }
    const out: ArchiveGroup[] = [];
    for (const p of projects) {
      const list = byProject.get(p.id);
      if (list) out.push({ key: p.id, name: p.name, color: projectAccent(p.color), sessions: list });
    }
    const loose = byProject.get("");
    if (loose) out.push({ key: "", name: "Home", sessions: loose });
    return out;
  }, [archived, projects, query]);

  const total = groups.reduce((sum, g) => sum + g.sessions.length, 0);
  useReportSidebarHit("archive", !query || total > 0);

  if (total === 0) return null;
  const shown = !!query || open;

  return (
    <div className="shrink-0 border-t border-border/60 bg-sidebar px-2 py-1">
      <Collapsible open={shown} onOpenChange={setOpen}>
        <div className="group/archive flex items-center gap-0.5">
          <button
            type="button"
            aria-expanded={shown}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11.5px] text-muted-foreground transition-colors hover:bg-sidebar-accent/45 hover:text-sidebar-foreground"
            onClick={() => setOpen((v) => !v)}
          >
            <ChevronRight className={cn("size-3 shrink-0 transition-transform", shown && "rotate-90")} />
            <Archive className="size-3 shrink-0" />
            <span className="min-w-0 flex-1 truncate">Archived</span>
            <span className="tabular-nums text-muted-foreground/70">{total}</span>
          </button>
          {/* Only with the list open, so what it empties is in view. */}
          {shown && !query ? (
            <WithTooltip label="Empty archive">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Empty archive"
                className="size-6 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 group-hover/archive:opacity-100"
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
          <div className="max-h-[38vh] overflow-y-auto pb-1">
            {groups.map((group) => (
              <div key={group.key || "home"} className="pt-1">
                <div className="flex h-6 items-center gap-1.5 px-2 text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground/80">
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: group.color || "var(--muted-foreground)", opacity: group.color ? 1 : 0.4 }}
                  />
                  <span className="min-w-0 flex-1 truncate">{group.name}</span>
                  <span className="tabular-nums text-muted-foreground/60">{group.sessions.length}</span>
                </div>
                {group.sessions.map((session) => (
                  <ArchivedSessionRow key={session.id} session={session} />
                ))}
              </div>
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
