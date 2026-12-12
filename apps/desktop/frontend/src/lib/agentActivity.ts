export type ActivityRow = {
  sessionId: string;
  name: string;
  project?: string;
  color?: string;
};

export type ActivitySnapshot = {
  input: ActivityRow[];
  done: ActivityRow[];
  running: ActivityRow[];
};

const WORKING_STATES = new Set([
  "thinking",
  "searching",
  "tool_use",
  "editing",
  "running",
  "background",
  "connecting",
]);

export type ActivitySessionInput = {
  id: string;
  name: string;
  projectId?: string;
  createdAt?: string;
};

export type ActivityProjectInput = {
  id: string;
  name: string;
  color?: string;
};

/**
 * Derive cross-project agent activity ordered by urgency (needs-input, done, running)
 * and recency within each bucket.
 */
export function deriveAgentActivity(opts: {
  sessions: ActivitySessionInput[];
  projects: ActivityProjectInput[];
  paneAnimations: Record<string, string | undefined>;
  sessionNoticeAt?: Record<string, number | undefined>;
  chatWorkingIds?: ReadonlySet<string>;
}): ActivitySnapshot {
  const projectsById = new Map<string, ActivityProjectInput>();
  for (const p of opts.projects) {
    projectsById.set(p.id, p);
  }

  const input: ActivitySessionInput[] = [];
  const done: ActivitySessionInput[] = [];
  const running: ActivitySessionInput[] = [];

  for (const s of opts.sessions) {
    const anim = opts.paneAnimations[s.id];
    const chatBusy = opts.chatWorkingIds?.has(s.id) ?? false;
    if (anim === "action_required") {
      input.push(s);
    } else if (chatBusy || (anim && WORKING_STATES.has(anim))) {
      running.push(s);
    } else if (anim === "task_complete") {
      done.push(s);
    }
  }

  const recency = (s: ActivitySessionInput): number => {
    const noticeAt = opts.sessionNoticeAt?.[s.id];
    if (typeof noticeAt === "number" && Number.isFinite(noticeAt) && noticeAt > 0) {
      return noticeAt;
    }
    const created = s.createdAt ? Date.parse(s.createdAt) : NaN;
    return Number.isFinite(created) ? created : 0;
  };

  const byRecency = (a: ActivitySessionInput, b: ActivitySessionInput) => {
    const diff = recency(b) - recency(a);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  };

  const toRow = (s: ActivitySessionInput): ActivityRow => {
    const project = s.projectId ? projectsById.get(s.projectId) : undefined;
    return {
      sessionId: s.id,
      name: s.name || "Session",
      ...(project?.name ? { project: project.name } : {}),
      ...(project?.color ? { color: project.color } : {}),
    };
  };

  return {
    input: input.sort(byRecency).map(toRow),
    done: done.sort(byRecency).map(toRow),
    running: running.sort(byRecency).map(toRow),
  };
}

/** Compact fingerprint so hooks only push to Go when the visible snapshot changes. */
export function agentActivityKey(snap: ActivitySnapshot): string {
  const part = (rows: ActivityRow[]) =>
    rows.map((r) => `${r.sessionId}|${r.name}|${r.project || ""}|${r.color || ""}`).join(",");
  return `${part(snap.input)}#${part(snap.done)}#${part(snap.running)}`;
}
