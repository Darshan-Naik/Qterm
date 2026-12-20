import {
  ArchiveSession,
  DeleteArchivedSession,
  DeliverHandoff,
  EmptyArchivedSessions,
  ForkSession,
  ForkSessionFrom,
  HandoffToNewSessionWithAdapter,
  ListArchivedSessions,
  UnarchiveSession,
} from "../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { closeSessionPanes } from "@/lib/panes";
import { focusSession } from "@/lib/sessions";
import { mapLiveSessions, sortSessionsByStart } from "@/lib/sessionTitles";
import { uiStore, type SessionInfo } from "@/store/ui";
import { toast } from "sonner";

function mapArchived(raw: Array<Record<string, unknown>> | null | undefined): SessionInfo[] {
  const list = Array.isArray(raw) ? raw : [];
  return sortSessionsByStart(
    mapLiveSessions(
      list.map((s) => ({
        id: String(s.id || ""),
        name: String(s.name || "Session"),
        projectId: String(s.projectId || ""),
        cwd: String(s.cwd || ""),
        pinned: false,
        createdAt: typeof s.createdAt === "string" ? s.createdAt : undefined,
        kind: typeof s.kind === "string" ? s.kind : undefined,
        view: s.view === "chat" ? "chat" : "cli",
        adapterId: typeof s.adapterId === "string" ? s.adapterId : undefined,
        parentSessionId: typeof s.parentSessionId === "string" ? s.parentSessionId : undefined,
        createdBy: typeof s.createdBy === "string" ? s.createdBy : undefined,
        botId: typeof s.botId === "string" ? s.botId : undefined,
        agentCli: typeof s.agentCli === "string" ? s.agentCli : undefined,
      })),
      []
    )
  );
}

export async function refreshArchivedSessions() {
  try {
    const raw = await ListArchivedSessions();
    uiStore.set({ archivedSessions: mapArchived(raw as unknown as Array<Record<string, unknown>> | null) });
  } catch {
    uiStore.set({ archivedSessions: [] });
  }
}

function errMessage(e: unknown, fallback: string) {
  return String((e as { message?: string })?.message || e || fallback);
}

export async function archiveSession(sessionId: string) {
  const name = uiStore.get().sessions.find((s) => s.id === sessionId)?.name || "Session";
  const ok = await confirm({
    title: "Archive session?",
    description: `“${name}” will leave the live list. You can restore it later from Archived.`,
    confirmLabel: "Archive",
  });
  if (!ok) return;
  try {
    await closeSessionPanes(sessionId);
    await ArchiveSession(sessionId);
    uiStore.set({
      sessions: uiStore.get().sessions.filter((s) => s.id !== sessionId),
      handoffSourceId: uiStore.get().handoffSourceId === sessionId ? null : uiStore.get().handoffSourceId,
    });
    await refreshArchivedSessions();
    toast.message("Session archived");
  } catch (e) {
    toast.error(errMessage(e, "Could not archive session"));
  }
}

export async function unarchiveSession(sessionId: string) {
  try {
    const dto = await UnarchiveSession(sessionId);
    await refreshArchivedSessions();
    const info: SessionInfo = {
      id: dto.id,
      name: dto.name,
      projectId: dto.projectId || "",
      cwd: dto.cwd,
      pinned: dto.pinned,
      createdAt: dto.createdAt,
      kind: dto.kind,
      view: dto.view === "chat" ? "chat" : "cli",
      adapterId: dto.adapterId,
      parentSessionId: dto.parentSessionId,
      createdBy: dto.createdBy,
      botId: dto.botId,
      agentCli: dto.agentCli,
    };
    const sessions = sortSessionsByStart([
      ...uiStore.get().sessions.filter((s) => s.id !== info.id),
      info,
    ]);
    uiStore.set({ sessions });
    await focusSession(info.id);
    toast.message("Session restored");
  } catch (e) {
    toast.error(errMessage(e, "Could not restore session"));
  }
}

export async function deleteArchivedSession(sessionId: string) {
  const name = uiStore.get().archivedSessions.find((s) => s.id === sessionId)?.name || "Session";
  const ok = await confirm({
    title: "Delete archived session?",
    description: `“${name}” will be removed permanently. This cannot be undone.`,
    confirmLabel: "Delete",
    destructive: true,
  });
  if (!ok) return;
  try {
    await DeleteArchivedSession(sessionId);
    uiStore.set({
      archivedSessions: uiStore.get().archivedSessions.filter((s) => s.id !== sessionId),
    });
    toast.message("Archived session deleted");
  } catch (e) {
    toast.error(errMessage(e, "Could not delete archived session"));
  }
}

export async function emptyArchivedSessions() {
  const count = uiStore.get().archivedSessions.length;
  if (count === 0) return;
  const ok = await confirm({
    title: "Empty archive?",
    description: `${count} archived session${count === 1 ? "" : "s"} will be removed permanently. This cannot be undone.`,
    confirmLabel: "Empty archive",
    destructive: true,
  });
  if (!ok) return;
  try {
    const n = await EmptyArchivedSessions();
    uiStore.set({ archivedSessions: [] });
    toast.message(n ? `Removed ${n} archived session${n === 1 ? "" : "s"}` : "Archive empty");
  } catch (e) {
    toast.error(errMessage(e, "Could not empty archive"));
  }
}

/**
 * Archive every listed session in a project at once. The caller leaves out
 * what isn't the user's to archive (pinned, an orchestrator's, a bot's); the backend
 * refuses a managed session anyway, and that one is skipped.
 */
export async function requestArchiveSessions(sessions: readonly SessionInfo[], scope: string) {
  if (!sessions.length) return;
  const count = `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`;
  const ok = await confirm({
    title: `Archive ${count} in ${scope}?`,
    description: "Pinned, orchestrator and bot sessions stay.",
    confirmLabel: "Archive all",
  });
  if (!ok) return;
  const done = new Set<string>();
  for (const session of sessions) {
    try {
      await closeSessionPanes(session.id);
      await ArchiveSession(session.id);
      done.add(session.id);
    } catch {
      // Managed meanwhile: it stays.
    }
  }
  if (!done.size) return;
  const st = uiStore.get();
  uiStore.set({
    sessions: st.sessions.filter((s) => !done.has(s.id)),
    selectedSessionIds: st.selectedSessionIds.filter((id) => !done.has(id)),
    handoffSourceId: done.has(st.handoffSourceId || "") ? null : st.handoffSourceId,
  });
  await refreshArchivedSessions();
  toast.message(`${done.size} ${done.size === 1 ? "session" : "sessions"} archived`);
}

export async function archiveSelectedSessions() {
  const ids = uiStore.get().selectedSessionIds.slice();
  if (ids.length === 0) return;
  const ok = await confirm({
    title: `Archive ${ids.length} sessions?`,
    description: "Selected sessions will leave the live list. You can restore them later from Archived.",
    confirmLabel: "Archive",
  });
  if (!ok) return;
  for (const id of ids) {
    try {
      await closeSessionPanes(id);
      await ArchiveSession(id);
    } catch (e) {
      toast.error(errMessage(e, "Could not archive session"));
      return;
    }
  }
  const selected = new Set(ids);
  uiStore.set({
    sessions: uiStore.get().sessions.filter((s) => !selected.has(s.id)),
    selectedSessionIds: [],
    handoffSourceId: selected.has(uiStore.get().handoffSourceId || "")
      ? null
      : uiStore.get().handoffSourceId,
  });
  await refreshArchivedSessions();
  toast.message(`${ids.length} sessions archived`);
}

export async function forkSession(sessionId: string) {
  return forkSessionFrom(sessionId);
}

export async function forkSessionFrom(sessionId: string, fromItemId?: string) {
  try {
    const dto = fromItemId ? await ForkSessionFrom(sessionId, fromItemId) : await ForkSession(sessionId);
    const info: SessionInfo = {
      id: dto.id,
      name: dto.name,
      projectId: dto.projectId || "",
      cwd: dto.cwd,
      pinned: dto.pinned,
      createdAt: dto.createdAt,
      kind: dto.kind || "agent",
      view: dto.view === "chat" ? "chat" : "cli",
      adapterId: dto.adapterId,
      parentSessionId: dto.parentSessionId || sessionId,
      createdBy: dto.createdBy,
      botId: dto.botId,
      agentCli: dto.agentCli,
    };
    uiStore.set({
      sessions: sortSessionsByStart([...uiStore.get().sessions.filter((s) => s.id !== info.id), info]),
    });
    await focusSession(info.id);
    toast.success("Session forked", {
      description: fromItemId
        ? "The new session picks up from just before that message."
        : "The new session carries on from the same conversation.",
    });
    return info;
  } catch (e) {
    toast.error(errMessage(e, "Couldn’t fork the session"));
    return null;
  }
}

export async function handOffToNewSession(sourceId: string, adapterId = "") {
  try {
    const dto = await HandoffToNewSessionWithAdapter(sourceId, adapterId);
    const info: SessionInfo = {
      id: dto.id,
      name: dto.name,
      projectId: dto.projectId || "",
      cwd: dto.cwd,
      pinned: dto.pinned,
      createdAt: dto.createdAt,
      kind: dto.kind || "agent",
      view: dto.view === "chat" ? "chat" : "cli",
      adapterId: dto.adapterId,
      parentSessionId: dto.parentSessionId || sourceId,
      createdBy: dto.createdBy,
      botId: dto.botId,
      agentCli: dto.agentCli,
    };
    uiStore.set({
      sessions: sortSessionsByStart([
        ...uiStore.get().sessions.filter((s) => s.id !== info.id),
        info,
      ]),
    });
    await focusSession(info.id);
    toast.message("Handed off to a new session");
    return info;
  } catch (e) {
    toast.error(errMessage(e, "Hand off failed"));
    return null;
  }
}

export async function handOffToExistingSession(sourceId: string, targetId: string) {
  try {
    await DeliverHandoff(sourceId, targetId);
    await focusSession(targetId);
    toast.message("Hand off delivered");
    return true;
  } catch (e) {
    toast.error(errMessage(e, "Hand off failed"));
    return false;
  }
}

export function openHandoffTray(sessionId: string) {
  uiStore.set({ handoffSourceId: sessionId });
}

export function closeHandoffTray() {
  uiStore.set({ handoffSourceId: null });
}
