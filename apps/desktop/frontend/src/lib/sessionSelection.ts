import { uiStore } from "@/store/ui";

/** Toggle or range-select live sessions in the sidebar. */
export function selectSession(sessionId: string, opts?: { additive?: boolean; rangeTo?: string }) {
  const id = sessionId.trim();
  if (!id) return;
  const current = uiStore.get().selectedSessionIds;
  if (opts?.rangeTo) {
    const sessions = uiStore.get().sessions.map((s) => s.id);
    const a = sessions.indexOf(opts.rangeTo);
    const b = sessions.indexOf(id);
    if (a >= 0 && b >= 0) {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      const range = sessions.slice(lo, hi + 1);
      const set = new Set(opts.additive ? current : []);
      for (const sid of range) set.add(sid);
      uiStore.set({ selectedSessionIds: [...set] });
      return;
    }
  }
  if (opts?.additive) {
    if (current.includes(id)) {
      uiStore.set({ selectedSessionIds: current.filter((x) => x !== id) });
    } else {
      uiStore.set({ selectedSessionIds: [...current, id] });
    }
    return;
  }
  uiStore.set({ selectedSessionIds: [id] });
}

export function clearSessionSelection() {
  if (uiStore.get().selectedSessionIds.length === 0) return;
  uiStore.set({ selectedSessionIds: [] });
}

export function isSessionSelected(sessionId: string): boolean {
  return uiStore.get().selectedSessionIds.includes(sessionId);
}
