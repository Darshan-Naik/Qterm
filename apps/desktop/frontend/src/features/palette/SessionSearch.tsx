import { useEffect, useMemo, useState } from "react";
import { Command } from "cmdk";
import { TextSearch } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SearchCommand } from "@/components/ui/search-command";
import { formatAge } from "@/features/sidebar/sidebarStatus";
import { listedSessions } from "@/lib/listedSession";
import { unarchiveSession } from "@/lib/sessionArchive";
import { focusSession } from "@/lib/sessions";
import { uiStore, useUI, type SessionInfo } from "@/store/ui";
import type { Hit } from "../../../bindings/qterm/internal/sessionsearch/models";
import { SessionSearchRow } from "./SessionSearchRow";
import { useSessionSearch } from "./useSessionSearch";

const MAX_RECENT = 12;

/**
 * Search in what was said in every session, archived ones too: sessions named
 * after it first, then where the user asked about it, then where the agent
 * answered. With nothing typed, the sessions last worked in.
 */
export function SessionSearch() {
  const open = useUI((s) => s.sessionSearchOpen);
  const sessions = useUI((s) => s.sessions);
  const archived = useUI((s) => s.archivedSessions);
  const projects = useUI((s) => s.projects);
  const sessionAgents = useUI((s) => s.sessionAgents);
  const activityAt = useUI((s) => s.sessionActivityAt);
  const [q, setQ] = useState("");
  const query = q.trim();
  const hits = useSessionSearch(query, open);
  useEffect(() => {
    if (!open) setQ("");
  }, [open]);

  const agentOf = (s: SessionInfo) => sessionAgents[s.id] || s.adapterId || s.agentCli || "";
  const workedAt = (s: SessionInfo) => activityAt[s.id] || (s.createdAt ? Date.parse(s.createdAt) : 0);

  const byId = useMemo(() => new Map([...archived, ...sessions].map((s) => [s.id, s])), [archived, sessions]);
  const live = useMemo(() => new Set(sessions.map((s) => s.id)), [sessions]);

  const rows: { session: SessionInfo; hit?: Hit }[] = !open
    ? []
    : query
      ? hits.flatMap((hit) => {
          const session = byId.get(hit.sessionId);
          return session ? [{ session, hit }] : [];
        })
      : listedSessions(sessions)
          .filter((s) => agentOf(s))
          .sort((a, b) => workedAt(b) - workedAt(a))
          .slice(0, MAX_RECENT)
          .map((session) => ({ session }));

  const setOpen = (next: boolean) => uiStore.set({ sessionSearchOpen: next });

  const select = ({ session, hit }: (typeof rows)[number]) => {
    setOpen(false);
    // A terminal has no conversation on the page to find the words in.
    const jump = hit?.jumpTo && session.view === "chat";
    uiStore.set({ chatJump: jump ? { sessionId: session.id, text: hit.jumpTo!, near: hit.text } : null });
    void (live.has(session.id) ? focusSession(session.id) : unarchiveSession(session.id));
  };

  const now = Date.now();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        position="top"
        size="lg"
        showClose={false}
        className="flex flex-col overflow-hidden rounded-lg p-0 shadow-xl"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Search in sessions</DialogTitle>
        <SearchCommand
          className="flex min-h-0 max-h-full flex-col overflow-hidden bg-popover"
          label="Search in sessions"
        >
          <div className="flex shrink-0 items-center gap-2 pl-3.5 pr-3">
            <TextSearch className="size-4 shrink-0 text-muted-foreground" />
            <Command.Input
              autoFocus
              value={q}
              onValueChange={setQ}
              placeholder={'Search in sessions, or "an exact phrase"'}
              className="h-11 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            />
            {query ? (
              <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/70">{rows.length}</span>
            ) : null}
          </div>
          <div className="mx-3 h-px shrink-0 bg-secondary" />
          <Command.List className="min-h-0 max-h-[50vh] flex-1 overflow-auto p-2">
            {rows.length === 0 ? (
              <div className="px-2 py-6 text-center text-[13px] text-muted-foreground">
                {query ? "No matching sessions" : "No sessions yet"}
              </div>
            ) : (
              rows.map((row) => (
                <Command.Item
                  key={row.session.id}
                  value={`session:${row.session.id}`}
                  onSelect={() => select(row)}
                  className="flex cursor-pointer items-center rounded-md px-2.5 py-1.5 text-[13px] aria-selected:bg-accent"
                >
                  <SessionSearchRow
                    session={row.session}
                    hit={row.hit}
                    agent={agentOf(row.session)}
                    project={projects.find((p) => p.id === row.session.projectId)}
                    age={formatAge(workedAt(row.session), now)}
                    archived={!live.has(row.session.id)}
                  />
                </Command.Item>
              ))
            )}
          </Command.List>
        </SearchCommand>
      </DialogContent>
    </Dialog>
  );
}
