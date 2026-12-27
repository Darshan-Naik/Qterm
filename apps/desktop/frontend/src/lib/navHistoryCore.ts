import type {
  AppMode,
  BrowserPanelState,
  FilesPanelState,
  GitPanelTarget,
  SettingsPage,
  SidebarView,
  TabReveal,
} from "../store/types.ts";

/** Navigable workspace location: the tab in front, where in it, and the tool view. */
export type NavSnapshot = {
  focusedSessionId: string | null;
  focusedPaneId: string | null;
  activeScope: string;
  /** The worktree picked in it, when no session says where it is. */
  activeCheckout?: string | null;
  sidebarView: SidebarView;
  /** The place in the file in front it was opened at: following a definition within a file is a step too. */
  reveal: TabReveal | null;
  gitPanel: GitPanelTarget | null;
  filesPanel: FilesPanelState | null;
  browserPanel: BrowserPanelState | null;
  appMode: AppMode;
  settingsPage: SettingsPage;
};

export const NAV_HISTORY_MAX = 100;

export function navSnapshotsEqual(a: NavSnapshot, b: NavSnapshot): boolean {
  return (
    a.focusedSessionId === b.focusedSessionId &&
    a.focusedPaneId === b.focusedPaneId &&
    a.activeScope === b.activeScope &&
    (a.activeCheckout ?? null) === (b.activeCheckout ?? null) &&
    a.sidebarView === b.sidebarView &&
    a.appMode === b.appMode &&
    a.settingsPage === b.settingsPage &&
    stableStringify(a.reveal) === stableStringify(b.reveal) &&
    stableStringify(a.gitPanel) === stableStringify(b.gitPanel) &&
    stableStringify(a.filesPanel) === stableStringify(b.filesPanel) &&
    stableStringify(a.browserPanel) === stableStringify(b.browserPanel)
  );
}

function stableStringify(value: unknown): string {
  return JSON.stringify(value ?? null);
}

/** Whether a place can still be shown: its session or tab may have closed since. */
export type IsReachable = (snap: NavSnapshot) => boolean;

/** In-memory back/forward stack (no store I/O). Places gone since are stepped over. */
export class NavHistoryStack {
  private entries: NavSnapshot[] = [];
  private index = -1;
  private readonly listeners = new Set<() => void>();
  private readonly reachable: IsReachable;

  constructor(reachable: IsReachable = () => true) {
    this.reachable = reachable;
  }

  reset() {
    this.entries = [];
    this.index = -1;
    this.notify();
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  canGoBack(): boolean {
    return this.nearest(-1) >= 0;
  }

  canGoForward(): boolean {
    return this.nearest(1) >= 0;
  }

  current(): NavSnapshot | null {
    return this.index >= 0 ? this.entries[this.index] : null;
  }

  push(snap: NavSnapshot) {
    const here = this.current();
    if (here && navSnapshotsEqual(here, snap)) return;
    this.entries = [...this.entries.slice(0, this.index + 1), snap].slice(-NAV_HISTORY_MAX);
    this.index = this.entries.length - 1;
    this.notify();
  }

  back(): NavSnapshot | null {
    return this.go(-1);
  }

  forward(): NavSnapshot | null {
    return this.go(1);
  }

  /** Something closed or came back, which may change where there is to go. */
  notify() {
    for (const cb of this.listeners) cb();
  }

  private go(direction: 1 | -1): NavSnapshot | null {
    const target = this.nearest(direction);
    if (target < 0) return null;
    this.index = target;
    this.notify();
    return this.entries[target];
  }

  /** The next place that way still there to show and not the one on screen, or -1. */
  private nearest(direction: 1 | -1): number {
    const here = this.current();
    if (!here) return -1;
    for (let i = this.index + direction; i >= 0 && i < this.entries.length; i += direction) {
      const snap = this.entries[i];
      if (this.reachable(snap) && !navSnapshotsEqual(snap, here)) return i;
    }
    return -1;
  }
}
