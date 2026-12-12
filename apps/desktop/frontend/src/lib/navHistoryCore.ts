import type {
  AppMode,
  BrowserPanelState,
  EditorOverlayState,
  FilesPanelState,
  GitPanelTarget,
  SettingsPage,
  SidebarView,
} from "../store/types.ts";

/** Navigable workspace location: session focus, tool view, and overlays. */
export type NavSnapshot = {
  focusedSessionId: string | null;
  focusedPaneId: string | null;
  activeScope: string;
  sidebarView: SidebarView;
  editorOverlay: EditorOverlayState | null;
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
    a.sidebarView === b.sidebarView &&
    a.appMode === b.appMode &&
    a.settingsPage === b.settingsPage &&
    stableStringify(a.editorOverlay) === stableStringify(b.editorOverlay) &&
    stableStringify(a.gitPanel) === stableStringify(b.gitPanel) &&
    stableStringify(a.filesPanel) === stableStringify(b.filesPanel) &&
    stableStringify(a.browserPanel) === stableStringify(b.browserPanel)
  );
}

function stableStringify(value: unknown): string {
  return JSON.stringify(value ?? null);
}

/** In-memory back/forward stack (no store I/O). */
export class NavHistoryStack {
  private entries: NavSnapshot[] = [];
  private index = -1;
  private readonly listeners = new Set<() => void>();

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
    return this.index > 0;
  }

  canGoForward(): boolean {
    return this.index >= 0 && this.index < this.entries.length - 1;
  }

  current(): NavSnapshot | null {
    return this.index >= 0 ? this.entries[this.index] : null;
  }

  push(snap: NavSnapshot) {
    if (this.index >= 0 && navSnapshotsEqual(this.entries[this.index], snap)) return;
    if (this.index < this.entries.length - 1) {
      this.entries = this.entries.slice(0, this.index + 1);
    }
    this.entries.push(snap);
    if (this.entries.length > NAV_HISTORY_MAX) {
      const drop = this.entries.length - NAV_HISTORY_MAX;
      this.entries = this.entries.slice(drop);
      this.index = this.entries.length - 1;
    } else {
      this.index = this.entries.length - 1;
    }
    this.notify();
  }

  back(): NavSnapshot | null {
    if (!this.canGoBack()) return null;
    this.index -= 1;
    this.notify();
    return this.entries[this.index];
  }

  forward(): NavSnapshot | null {
    if (!this.canGoForward()) return null;
    this.index += 1;
    this.notify();
    return this.entries[this.index];
  }

  private notify() {
    for (const cb of this.listeners) cb();
  }
}
