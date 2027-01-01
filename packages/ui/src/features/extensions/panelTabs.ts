// Extension panels open as workspace tabs: several at once, each kept
// mounted while another is in front, one or none shown over the panes.

export type PanelTab = {
  extensionId: string;
  panelId: string;
  title: string;
  entry: string;
  params?: Record<string, unknown>;
};

export type PanelTabs = {
  tabs: PanelTab[];
  /** The tab in front, or null when the panes are. */
  active: string | null;
};

export const panelKey = (p: Pick<PanelTab, "extensionId" | "panelId">): string =>
  `${p.extensionId}:${p.panelId}`;

/** Opens a panel's tab, or brings it to the front if it is open. */
export function openPanelTab(state: PanelTabs, panel: PanelTab): PanelTabs {
  const key = panelKey(panel);
  const at = state.tabs.findIndex((t) => panelKey(t) === key);
  // Opened again without params, the page keeps the ones it has.
  const tabs =
    at >= 0
      ? state.tabs.map((t, i) => (i === at ? { ...panel, params: panel.params ?? t.params } : t))
      : [...state.tabs, panel];
  return { tabs, active: key };
}

/** Closes a tab; when it was in front, its neighbour takes its place. */
export function closePanelTab(state: PanelTabs, key: string): PanelTabs {
  const at = state.tabs.findIndex((t) => panelKey(t) === key);
  if (at < 0) return state;
  const tabs = state.tabs.filter((_, i) => i !== at);
  if (state.active !== key) return { tabs, active: state.active };
  const next = tabs[Math.min(at, tabs.length - 1)];
  return { tabs, active: next ? panelKey(next) : null };
}

/** Drops the tabs of extensions that are gone or switched off. */
export function keepPanelTabs(state: PanelTabs, enabled: Set<string>): PanelTabs {
  const tabs = state.tabs.filter((t) => enabled.has(t.extensionId));
  if (tabs.length === state.tabs.length) return state;
  const active = tabs.some((t) => panelKey(t) === state.active) ? state.active : null;
  return { tabs, active };
}
