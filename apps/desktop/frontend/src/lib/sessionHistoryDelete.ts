import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  DeleteArchivedSession,
  DeleteSessionsWithHistory,
  ListAgentCLIs,
} from "../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { deleteSession, forgetRemovedSessions } from "@/lib/panes";
import { uiStore, type SessionInfo } from "@/store/ui";

/**
 * Deleting sessions together with the agent's own record of them, so they
 * can't be found or resumed from the agent's side either. Which agents keep
 * a record the app can delete comes from the adapters; it is read once and
 * again whenever a session menu opens.
 */
let historyAgents: ReadonlySet<string> = new Set();
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function refreshHistoryAgents(): Promise<void> {
  if (loading) return loading;
  loading = ListAgentCLIs()
    .then((list) => {
      const next = new Set<string>();
      for (const cli of list || []) if (cli.features?.history) next.add(cli.id);
      const same = next.size === historyAgents.size && [...next].every((id) => historyAgents.has(id));
      if (!same) {
        historyAgents = next;
        for (const fn of listeners) fn();
      }
    })
    .catch(() => {})
    .finally(() => {
      loading = null;
    });
  return loading;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (listeners.size === 1) void refreshHistoryAgents();
  return () => {
    listeners.delete(fn);
  };
}

function sessionAgent(session: Pick<SessionInfo, "adapterId" | "agentCli">): string {
  return session.agentCli || session.adapterId || "";
}

/** Whether the session's agent keeps a record the app can delete. */
export function useHasAgentHistory(session: Pick<SessionInfo, "adapterId" | "agentCli">): boolean {
  const agent = sessionAgent(session);
  return useSyncExternalStore(subscribe, () => !!agent && historyAgents.has(agent));
}

async function runDelete(ids: string[]): Promise<number> {
  try {
    const removed = (await DeleteSessionsWithHistory(ids)) || [];
    await forgetRemovedSessions(removed);
    return removed.length;
  } catch (e) {
    toast.error(errorMessage(e, "Could not delete the session"));
    return 0;
  }
}

/** The row's "Delete session & history": asks first. */
export async function requestDeleteWithHistory(session: SessionInfo) {
  const ok = await confirm({
    title: `Delete "${session.name}" and its history?`,
    description: "The agent's own record goes too. This cannot be undone.",
    confirmLabel: "Delete",
    destructive: true,
  });
  if (!ok) return;
  if (await runDelete([session.id])) toast.message("Session and history deleted");
}

/** Several sessions behind one prompt, e.g. a project's whole archive. */
export async function requestBulkDelete(
  sessions: readonly SessionInfo[],
  opts: { archived: boolean; withHistory: boolean; scope?: string }
) {
  if (!sessions.length) return;
  const noun = sessions.length === 1 ? "session" : "sessions";
  const count = `${sessions.length} ${opts.archived ? "archived " : ""}${noun}`;
  const ok = await confirm({
    title: `Delete ${count}${opts.scope ? ` in ${opts.scope}` : ""}?`,
    description: opts.withHistory
      ? "The agent's own records go too. This cannot be undone."
      : "This cannot be undone.",
    confirmLabel: "Delete",
    destructive: true,
  });
  if (!ok) return;
  // One may have been archived, restored or deleted while the question was up.
  const { sessions: live, archivedSessions } = uiStore.get();
  const there = new Set((opts.archived ? archivedSessions : live).map((s) => s.id));
  const n = await deleteSessions(sessions.filter((s) => there.has(s.id)), opts);
  if (n) {
    const unit = n === 1 ? "session" : "sessions";
    toast.message(opts.withHistory ? `Deleted ${n} ${unit} and history` : `Deleted ${n} ${unit}`);
  }
}

/**
 * Deletes sessions without asking, stopping at the first failure (it's
 * toasted). Returns how many went.
 */
export async function deleteSessions(
  sessions: readonly SessionInfo[],
  opts: { archived: boolean; withHistory: boolean }
): Promise<number> {
  const ids = sessions.map((s) => s.id);
  if (!ids.length) return 0;
  if (opts.withHistory) return runDelete(ids);
  // Without history: the existing per-session deletes.
  let n = 0;
  for (const id of ids) {
    try {
      if (opts.archived) {
        await DeleteArchivedSession(id);
        await forgetRemovedSessions([id]);
      } else {
        await deleteSession(id);
      }
      n++;
    } catch (e) {
      toast.error(errorMessage(e, "Could not delete the session"));
      break;
    }
  }
  return n;
}
