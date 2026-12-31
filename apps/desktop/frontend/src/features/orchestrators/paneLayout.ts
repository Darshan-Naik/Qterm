// The orchestrator view's three panes, side by side: which show, in what order
// and how wide. Pure, so the rules can be tested without the view.

export type OrchestratorPaneId = "graph" | "chat" | "log";

export type OrchestratorViewLayout = Record<OrchestratorPaneId, boolean> & {
  /** Left to right. */
  order: OrchestratorPaneId[];
  /** How the width is shared between the panes on show. */
  sizes: Record<OrchestratorPaneId, number>;
};

export const DEFAULT_ORCHESTRATOR_LAYOUT: OrchestratorViewLayout = {
  graph: true,
  log: true,
  chat: true,
  order: ["graph", "chat", "log"],
  sizes: { graph: 40, chat: 40, log: 24 },
};

/** The narrowest a pane goes, in px. */
export const MIN_ORCHESTRATOR_PANE = 240;

/** Below this width, the coordination log folds away transiently so the graph and chat stay readable. */
export const NARROW_FOLD_WIDTH = 560;

export type NarrowLogOverride = "show" | "hide" | null;

/**
 * The layout to render at the container's current width. Below `NARROW_FOLD_WIDTH`,
 * the coordination log auto-folds away without overwriting the saved preference
 * unless the user explicitly asks to show it while narrow.
 */
export function effectiveOrchestratorLayout(
  layout: OrchestratorViewLayout,
  width: number,
  narrowLogOverride: NarrowLogOverride
): { layout: OrchestratorViewLayout; narrowForLog: boolean } {
  const narrowForLog = width > 0 && width < NARROW_FOLD_WIDTH && (layout.graph || layout.chat);
  if (!narrowForLog) return { layout, narrowForLog: false };
  const log = narrowLogOverride === "show";
  return { layout: log === layout.log ? layout : { ...layout, log }, narrowForLog: true };
}

const isPane = (id: unknown): id is OrchestratorPaneId => id === "graph" || id === "chat" || id === "log";

/** A saved layout made whole. One from before panes could be moved says only `chatFirst`. */
export function readOrchestratorLayout(saved: Record<string, unknown>): OrchestratorViewLayout {
  const base = DEFAULT_ORCHESTRATOR_LAYOUT;
  const shown = (id: OrchestratorPaneId) => (typeof saved[id] === "boolean" ? (saved[id] as boolean) : base[id]);
  const kept = Array.isArray(saved.order) ? [...new Set(saved.order.filter(isPane))] : [];
  const order: OrchestratorPaneId[] =
    kept.length === base.order.length ? kept : saved.chatFirst === true ? ["chat", "graph", "log"] : base.order;
  const widths = (saved.sizes && typeof saved.sizes === "object" ? saved.sizes : {}) as Record<string, unknown>;
  const size = (id: OrchestratorPaneId) => {
    const n = widths[id];
    return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : base.sizes[id];
  };
  const panes = { graph: shown("graph"), chat: shown("chat"), log: shown("log") };
  return {
    // Never save the view into a blank page.
    ...(panes.graph || panes.chat || panes.log ? panes : { graph: true, chat: true, log: true }),
    order,
    sizes: { graph: size("graph"), chat: size("chat"), log: size("log") },
  };
}

export function swapPanes(
  order: readonly OrchestratorPaneId[],
  a: OrchestratorPaneId,
  b: OrchestratorPaneId
): OrchestratorPaneId[] {
  return order.map((id) => (id === a ? b : id === b ? a : id));
}

/** Two neighbours share out the width they have between them: `share` of it goes to the left one. */
export function resizePanes(
  sizes: OrchestratorViewLayout["sizes"],
  left: OrchestratorPaneId,
  right: OrchestratorPaneId,
  share: number
): OrchestratorViewLayout["sizes"] {
  const both = sizes[left] + sizes[right];
  return { ...sizes, [left]: both * share, [right]: both * (1 - share) };
}
