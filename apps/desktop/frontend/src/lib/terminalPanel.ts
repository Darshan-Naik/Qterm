import { currentScope } from "@/lib/sessions";
import { randomTerminalName } from "@/lib/terminalNames";
import {
  findLeafBySession,
  leaf,
  listLeaves,
  removePane,
  setSplitSize,
  splitPane,
  uiStore,
  type SessionInfo,
  type SplitNode,
  type UIState,
} from "@/store/ui";
import { CreateSession, SaveLayout, SetFocusedSession } from "../../wailsjs/go/main/App";

// Share of the column the code above keeps when a shell opens below it.
const ABOVE_SHARE = 0.68;

// Where focus goes back to when the shell is put away.
let returnTo: { paneId: string; sessionId: string } | null = null;

/** A plain shell: not an agent, not a bot's worker. */
function isShell(s: UIState, session: SessionInfo | undefined, projectId: string): session is SessionInfo {
  return (
    !!session &&
    session.projectId === projectId &&
    (session.kind || "terminal") !== "agent" &&
    !session.botId &&
    !s.sessionAgents[session.id]
  );
}

/** The pane showing one of this project's shells, if any. */
export function shownShellPane(s: UIState, projectId: string | null): string | null {
  if (!projectId) return null;
  for (const l of listLeaves(s.splitTree)) {
    if (isShell(s, s.sessions.find((x) => x.id === l.sessionId), projectId)) return l.id;
  }
  return null;
}

/** A shell sits beside other work, so the toggle can put it away. */
export function isTerminalPanelOpen(s: UIState, projectId: string | null): boolean {
  return !!shownShellPane(s, projectId) && listLeaves(s.splitTree).length > 1;
}

function splitOf(node: SplitNode, childId: string): string | null {
  if (node.type === "leaf") return null;
  if (node.children.some((c) => c.id === childId)) return node.id;
  return splitOf(node.children[0], childId) || splitOf(node.children[1], childId);
}

async function commit(next: SplitNode | null, focus: { paneId: string; sessionId: string } | null) {
  uiStore.set({
    splitTree: next,
    focusedPaneId: focus?.paneId ?? null,
    focusedSessionId: focus?.sessionId ?? null,
    editorOverlay: null,
  });
  if (focus) void SetFocusedSession(focus.sessionId);
  await SaveLayout(currentScope(), next as never);
}

/**
 * Open or put away a plain shell under the work in front, like a terminal
 * panel. Reuses the project's newest shell; makes one when it has none.
 */
export async function toggleProjectTerminal(projectId: string) {
  const s = uiStore.get();
  const shownPane = shownShellPane(s, projectId);
  if (shownPane && s.splitTree) {
    const leaves = listLeaves(s.splitTree);
    if (leaves.length > 1) {
      const next = removePane(s.splitTree, shownPane);
      const left = listLeaves(next);
      const back = returnTo && left.find((l) => l.id === returnTo?.paneId);
      const focus = back ?? left[0];
      returnTo = null;
      await commit(next, focus ? { paneId: focus.id, sessionId: focus.sessionId } : null);
      return;
    }
  }
  // The shell is already the only thing in front.
  if (shownPane) return;

  const project = s.projects.find((p) => p.id === projectId);
  let shell = [...s.sessions].reverse().find((x) => isShell(s, x, projectId));
  if (!shell) {
    const name = randomTerminalName(s.sessions.map((x) => x.name));
    const created = await CreateSession(projectId, name, project?.path || "");
    shell = {
      id: created.id,
      name: created.name,
      projectId: created.projectId || projectId,
      cwd: created.cwd,
      kind: "terminal",
      createdAt: new Date().toISOString(),
    };
  }

  await showSessionBelow(shell);
}

/**
 * Put a session in a pane under the one in front (or focus it where it
 * already is). Used for shells and script runs.
 */
export async function showSessionBelow(session: SessionInfo) {
  // Read now so layout changes made while the caller awaited are kept.
  const now = uiStore.get();
  const existing = findLeafBySession(now.splitTree, session.id);
  if (existing) {
    await commit(now.splitTree, { paneId: existing.id, sessionId: session.id });
    return;
  }
  const sessions = now.sessions.some((x) => x.id === session.id) ? now.sessions : [...now.sessions, session];
  const leaves = listLeaves(now.splitTree);
  const anchor = leaves.find((l) => l.id === now.focusedPaneId) ?? leaves[0];
  let next: SplitNode;
  if (now.splitTree && anchor) {
    returnTo = { paneId: anchor.id, sessionId: anchor.sessionId };
    next = splitPane(now.splitTree, anchor.id, "vertical", session.id);
    const added = findLeafBySession(next, session.id);
    const split = added ? splitOf(next, added.id) : null;
    if (split) next = setSplitSize(next, split, ABOVE_SHARE);
  } else {
    next = leaf(session.id);
  }
  uiStore.set({ sessions });
  const shown = findLeafBySession(next, session.id);
  await commit(next, shown ? { paneId: shown.id, sessionId: session.id } : null);
}
