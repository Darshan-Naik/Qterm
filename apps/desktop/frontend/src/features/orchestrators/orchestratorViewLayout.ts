/** Which panes the orchestrator view shows and on which side the chat sits (per device). */
export type OrchestratorViewLayout = {
  graph: boolean;
  log: boolean;
  chat: boolean;
  /** Chat on the left of the graph instead of the right. */
  chatFirst: boolean;
};

const KEY = "qterm:orchestrator-view-layout";
const DEFAULT_LAYOUT: OrchestratorViewLayout = { graph: true, log: true, chat: true, chatFirst: false };

export function loadOrchestratorViewLayout(): OrchestratorViewLayout {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<OrchestratorViewLayout>;
    const next = { ...DEFAULT_LAYOUT, ...parsed };
    // Never save the view into a blank page.
    if (!next.graph && !next.log && !next.chat) return DEFAULT_LAYOUT;
    return next;
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function saveOrchestratorViewLayout(layout: OrchestratorViewLayout) {
  try {
    localStorage.setItem(KEY, JSON.stringify(layout));
  } catch {
    // Per-device convenience only.
  }
}
