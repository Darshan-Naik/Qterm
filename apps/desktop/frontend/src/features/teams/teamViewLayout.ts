/** Which panes the team view shows and on which side the chat sits (per device). */
export type TeamViewLayout = {
  graph: boolean;
  log: boolean;
  chat: boolean;
  /** Chat on the left of the graph instead of the right. */
  chatFirst: boolean;
};

const KEY = "qterm:team-view-layout";
const DEFAULT_LAYOUT: TeamViewLayout = { graph: true, log: true, chat: true, chatFirst: false };

export function loadTeamViewLayout(): TeamViewLayout {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<TeamViewLayout>;
    const next = { ...DEFAULT_LAYOUT, ...parsed };
    // Never save the view into a blank page.
    if (!next.graph && !next.log && !next.chat) return DEFAULT_LAYOUT;
    return next;
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function saveTeamViewLayout(layout: TeamViewLayout) {
  try {
    localStorage.setItem(KEY, JSON.stringify(layout));
  } catch {
    // Per-device convenience only.
  }
}
