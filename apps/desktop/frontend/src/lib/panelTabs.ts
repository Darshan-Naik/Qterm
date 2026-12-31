// A file, a diff, a changes review and a pull request each open as a tab in the
// pane tree, beside session tabs. The tab's id says all of what it shows, so a
// saved layout brings it back with nothing else kept. Pure, so the ids and the
// rules around them can be tested without the store.

import type { SplitNode, TabState } from "../store/types.ts";

export type FileTab = {
  kind: "file";
  /** Null for a file in no project; its path is absolute then. */
  projectId: string | null;
  /** The checkout it is in, when that isn't the project's own folder. */
  repoPath?: string;
  path: string;
};

export type DiffTab = {
  kind: "diff";
  /** "" for a repository that isn't a project; repoPath says where it is then. */
  projectId: string;
  repoPath?: string;
  path: string;
  staged: boolean;
  commit?: string;
  oldPath?: string;
  base?: string;
};

export type ReviewTab = { kind: "review"; projectId: string; repoPath?: string };

export type PullRequestTab = {
  kind: "pull-request";
  projectId: string;
  repoPath: string;
  /** Unset: the checked-out branch's own, with the list and the new one beside it. */
  number?: number;
};

export type BrowserTab = {
  kind: "browser";
  projectId: string;
  tabId?: string;
  repoPath?: undefined;
};

export type PanelTab = FileTab | DiffTab | ReviewTab | PullRequestTab | BrowserTab;
export type PanelTabKind = PanelTab["kind"];

const KINDS: readonly PanelTabKind[] = ["file", "diff", "review", "pull-request", "browser"];
const prefixOf = (kind: PanelTabKind) => `qterm-${kind}:`;

export function panelTabId(tab: PanelTab): string {
  const q = new URLSearchParams();
  const put = (key: string, value: string | number | null | undefined) => {
    if (value) q.set(key, String(value));
  };
  // Always in this order: the same thing has one id.
  put("projectId", tab.projectId);
  put("repoPath", tab.repoPath);
  if (tab.kind === "file" || tab.kind === "diff") put("path", tab.path);
  if (tab.kind === "diff") {
    put("staged", tab.staged ? 1 : 0);
    put("commit", tab.commit);
    put("oldPath", tab.oldPath);
    put("base", tab.base);
  }
  if (tab.kind === "pull-request") put("number", tab.number);
  if (tab.kind === "browser") put("tabId", tab.tabId);
  return prefixOf(tab.kind) + q.toString();
}

function parse(tabId: string): PanelTab | null {
  const kind = KINDS.find((k) => tabId.startsWith(prefixOf(k)));
  if (!kind) return null;
  const q = new URLSearchParams(tabId.slice(prefixOf(kind).length));
  const text = (key: string) => q.get(key) || undefined;
  const projectId = q.get("projectId") ?? "";
  const repoPath = text("repoPath");
  const path = text("path");
  switch (kind) {
    case "file":
      return path ? { kind, projectId: projectId || null, repoPath, path } : null;
    case "diff":
      if (!path || !(projectId || repoPath)) return null;
      return {
        kind,
        projectId,
        repoPath,
        path,
        staged: q.has("staged"),
        commit: text("commit"),
        oldPath: text("oldPath"),
        base: text("base"),
      };
    case "review":
      return projectId || repoPath ? { kind, projectId, repoPath } : null;
    case "pull-request": {
      const number = Number(q.get("number"));
      if (!repoPath) return null;
      return { kind, projectId, repoPath, number: number > 0 ? number : undefined };
    }
    case "browser":
      return projectId ? { kind, projectId, tabId: text("tabId") } : null;
  }
}

// Asked by store selectors on every change, so an id is only read once.
const known = new Map<string, PanelTab | null>();
const MAX_KNOWN = 500;

/** What a tab id shows, or null for a session (or any other) tab. The same id gives the same object. */
export function parsePanelTab(tabId: string | null | undefined): PanelTab | null {
  if (!tabId?.startsWith("qterm-")) return null;
  let tab = known.get(tabId);
  if (tab === undefined) {
    tab = parse(tabId);
    if (known.size >= MAX_KNOWN) known.clear();
    known.set(tabId, tab);
  }
  return tab;
}

export function isPanelTab(tabId: string | null | undefined): boolean {
  return parsePanelTab(tabId) !== null;
}

export function parseFileTab(tabId: string | null | undefined): FileTab | null {
  const tab = parsePanelTab(tabId);
  return tab?.kind === "file" ? tab : null;
}

const baseName = (path: string) => path.replace(/\/+$/, "").split("/").pop() || path;

/** A tab's name in the strip and the breadcrumb. */
export function panelTabTitle(tab: PanelTab, projectPath?: string): string {
  switch (tab.kind) {
    case "file":
    case "diff":
      return baseName(tab.path);
    case "review": {
      const elsewhere = tab.repoPath && tab.repoPath !== projectPath;
      return elsewhere ? `Review · ${baseName(tab.repoPath!)}` : "Review";
    }
    case "pull-request":
      return tab.number ? `PR #${tab.number}` : "Pull requests";
    case "browser":
      return "Browser";
  }
}

/** What a tab is of, in full: its tooltip. */
export function panelTabDetail(tab: PanelTab): string {
  switch (tab.kind) {
    case "file":
      return tab.path;
    case "diff":
      return `${tab.oldPath ? `${tab.oldPath} → ` : ""}${tab.path} · ${diffScopeLabel(tab)}`;
    case "review":
      return tab.repoPath ?? "Review changes";
    case "pull-request":
      return tab.number ? `Pull request #${tab.number}` : "Pull requests";
    case "browser":
      return "Browser";
  }
}

/** Which change a diff shows. */
export function diffScopeLabel(tab: Pick<DiffTab, "staged" | "commit" | "base">): string {
  if (tab.commit && tab.base) return `${tab.base.slice(0, 7)}..${tab.commit.slice(0, 7)}`;
  if (tab.commit) return `Commit ${tab.commit.slice(0, 7)}`;
  if (tab.base === "HEAD") return "Uncommitted";
  if (tab.base) return `vs ${tab.base.replace(/^origin\//, "")}`;
  return tab.staged ? "Staged" : "Working tree";
}

type TabStates = Readonly<Record<string, TabState>>;

/**
 * The tab the next one opened to look at takes the place of: the one of its
 * kind that is only being looked at. A pinned one stays, and an edited one is
 * no longer only looked at.
 */
export function previewTabOf(kind: PanelTabKind, tabIds: readonly string[], states: TabStates): string | null {
  for (const id of tabIds) {
    const state = states[id];
    if (state?.preview && !state.pinned && parsePanelTab(id)?.kind === kind) return id;
  }
  return null;
}

/** Forgets what was known of tabs that are gone. Returns `states` itself when none are. */
export function pruneTabStates(states: Record<string, TabState>, open: ReadonlySet<string>): Record<string, TabState> {
  const gone = Object.keys(states).filter((id) => !open.has(id));
  if (gone.length === 0) return states;
  const next = { ...states };
  for (const id of gone) delete next[id];
  return next;
}

/** The tree with one tab showing something else in the same place, as when its file is renamed. */
export function replaceTabId(node: SplitNode, from: string, to: string): SplitNode {
  if (node.type === "split") {
    return { ...node, children: [replaceTabId(node.children[0], from, to), replaceTabId(node.children[1], from, to)] };
  }
  if (node.sessionId !== from && !node.tabs?.includes(from)) return node;
  return {
    ...node,
    sessionId: node.sessionId === from ? to : node.sessionId,
    tabs: node.tabs?.map((id) => (id === from ? to : id)),
  };
}

/** Which of these tabs a restored layout keeps: those whose project is still there. */
export function livePanelTabs(tabIds: readonly string[], projectIds: ReadonlySet<string>): string[] {
  return tabIds.filter((id) => {
    const tab = parsePanelTab(id);
    return !!tab && (!tab.projectId || projectIds.has(tab.projectId));
  });
}
