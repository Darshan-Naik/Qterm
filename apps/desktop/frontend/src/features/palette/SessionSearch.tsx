import { useMemo, useState } from "react";
import { TextSearch } from "lucide-react";
import { PaletteEmpty, PaletteSectionLabel, PaletteShell, type PaletteHint } from "@/components/palette";
import { formatAge } from "@/features/sidebar/sidebarStatus";
import { listedSessions } from "@/lib/listedSession";
import { unarchiveSession } from "@/lib/sessionArchive";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { uiStore, useUI, type SessionInfo } from "@/store/ui";
import type { Hit } from "../../../bindings/qterm/internal/sessionsearch/models";
import { SessionSearchRow } from "./SessionSearchRow";
import { useSessionSearch } from "./useSessionSearch";

const MAX_RECENT = 12;

const SESSION_SEARCH_HINTS: readonly PaletteHint[] = [
  { keys: "↑↓", label: "Navigate" },
  { keys: "↵", label: "Open" },
  { keys: "Esc", label: "Close" },
];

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

  const select = (row: (typeof rows)[number] | undefined) => {
    if (!row) return;
    const { session, hit } = row;
    setOpen(false);
    // A terminal has no conversation on the page to find the words in.
    const jump = hit?.jumpTo && session.view === "chat";
    uiStore.set({ chatJump: jump ? { sessionId: session.id, text: hit.jumpTo!, near: hit.text } : null });
    void (live.has(session.id) ? focusSession(session.id) : unarchiveSession(session.id));
  };

  const now = Date.now();
  return (
    <PaletteShell
      open={open}
      size="lg"
      onOpenChange={setOpen}
      label="Search in sessions"
      icon={<TextSearch className="size-4 shrink-0 text-muted-foreground" />}
      query={q}
      onQueryChange={setQ}
      placeholder={'Search in sessions, or "an exact phrase"'}
      status={query ? rows.length : undefined}
      itemCount={rows.length}
      hints={SESSION_SEARCH_HINTS}
      onSubmit={(index) => select(rows[index])}
    >
      {({ activeIndex, setActiveIndex, optionId }) =>
        rows.length === 0 ? (
          <PaletteEmpty>{query ? "No matching sessions" : "No sessions yet"}</PaletteEmpty>
        ) : (
          <>
            {query ? null : <PaletteSectionLabel>Recent</PaletteSectionLabel>}
            {rows.map((row, index) => {
              const active = index === activeIndex;
              return (
                <button
                  key={row.session.id}
                  id={optionId(index)}
                  type="button"
                  role="option"
                  aria-selected={active}
                  tabIndex={-1}
                  data-palette-index={index}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => select(row)}
                  className={cn(
                    "flex w-full cursor-pointer items-center rounded-md px-2.5 py-1.5 text-left text-sm transition-colors",
                    active ? "bg-accent text-accent-foreground" : "text-foreground/90 hover:bg-hover",
                  )}
                >
                  <SessionSearchRow
                    session={row.session}
                    hit={row.hit}
                    agent={agentOf(row.session)}
                    project={projects.find((p) => p.id === row.session.projectId)}
                    age={formatAge(workedAt(row.session), now)}
                    archived={!live.has(row.session.id)}
                  />
                </button>
              );
            })}
          </>
        )
      }
    </PaletteShell>
  );
}
