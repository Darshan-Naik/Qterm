import type { Snippet } from "@/lib/snippets";
import type { KeybindingOverrides, KeyChord } from "@/lib/shortcuts/types";
import type { SidebarGroupBy, SidebarLayout } from "./defaults";
import type { BarLayout } from "@/features/bars/barLayout";

export type { SidebarGroupBy, SidebarLayout } from "./defaults";

export type ThemeMode = "system" | "dark" | "modern-dark" | "light";

export const THEME_MODES: ThemeMode[] = ["system", "dark", "modern-dark", "light"];

export function isThemeMode(value: string): value is ThemeMode {
  return (THEME_MODES as string[]).includes(value);
}
export type AnimateState =
  | "none"
  | "idle"
  | "thinking"
  | "searching"
  | "tool_use"
  | "editing"
  | "running"
  | "background"
  | "connecting"
  | "compacting"
  | "action_required"
  | "task_complete";

/** What one session's agent is doing, as the app reports it (internal/activity). */
export type SessionState = {
  sessionId: string;
  status: AnimateState;
  alive: boolean;
  agentUp: boolean;
  working: boolean;
  blocked: boolean;
  /** Something in the terminal asked for the user, without the agent being stopped. */
  flagged: boolean;
  unread: boolean;
  failed: boolean;
  compacting: boolean;
  tool?: string;
  /** Sub-agents and commands running in the background, which outlive a turn. */
  agents: number;
  commands: number;
  notice?: string;
  since: number;
  lastEventAt: number;
};
export type SettingsPage =
  | "appearance"
  | "terminal"
  | "browser"
  | "agent"
  | "shortcuts"
  | "snippets"
  | "extensions"
  | "memory"
  | "teams"
  | "instructions"
  | "permissions"
  | "account"
  | "updates";
export type AppMode = "workspace" | "settings" | "setup";
export type SidebarFooterId = "palette" | "agent" | "theme" | "settings";


/**
 * Active right tool panel. `"sessions"` means the right panel is closed;
 * the left sidebar always shows the projects/sessions hierarchy.
 * `"session"` opens the session inspector on the right.
 */
export type SidebarView = "sessions" | "session" | "files" | "git" | "browser" | string;

export type AppUpdateInfo = {
  available: boolean;
  currentVersion: string;
  latestVersion: string;
  downloadUrl: string;
  releaseUrl: string;
  releaseNotes: string;
  skipped: boolean;
  state: string;
  bytes: number;
  total: number;
  error: string;
};

export type { KeybindingOverrides, Snippet };

export type SplitNode =
  | { type: "leaf"; id: string; sessionId: string; tabs?: string[] }
  | {
      type: "split";
      id: string;
      direction: "horizontal" | "vertical";
      size: number;
      children: [SplitNode, SplitNode];
    };

export type SplitLeaf = Extract<SplitNode, { type: "leaf" }>;

export type SessionView = "cli" | "chat";

export type SessionInfo = {
  id: string;
  name: string;
  projectId: string;
  cwd: string;
  pinned?: boolean;
  /** ISO start time — sidebar sorts oldest → newest. */
  createdAt?: string;
  /** agent | terminal; empty means terminal. */
  kind?: string;
  /** cli | chat; empty means cli. */
  view?: SessionView;
  adapterId?: string;
  parentSessionId?: string;
  createdBy?: string;
  botId?: string;
  agentCli?: string;
  /** The user's place for it in its project (1 first); unset follows the placed ones. */
  sortOrder?: number;
  /** The app extension that started it, if one did. */
  extensionId?: string;
  /** An extension's background run: listed under the extension, not with the user's sessions. */
  background?: boolean;
};

export type ProjectInfo = {
  id: string;
  name: string;
  path: string;
  /** ISO — sidebar sorts oldest → newest by when added. */
  addedAt?: string;
  /** #RRGGBB rail accent. */
  color?: string;
  /** Sidebar group membership. */
  groupId?: string;
  worktreeSetup?: string;
  worktreeCleanup?: string;
  worktreeShared?: string;
};

export type ProjectGroupInfo = {
  id: string;
  name: string;
  createdAt?: string;
};

export type HookIntent = {
  id: string;
  hookId: string;
  sessionId: string;
  type: string;
  payload: Record<string, unknown>;
};

export type UIState = {
  /** False until config is read so first-run setup can replace the workspace without a flash. */
  uiReady: boolean;
  sidebarOpen: boolean;
  sidebarWidth: number;
  activeScope: string;
  focusedPaneId: string | null;
  focusedSessionId: string | null;
  theme: ThemeMode;
  fontSize: number;
  /** Empty = macOS default app for source files. */
  defaultIDE: string;
  /** Whole-app UI zoom percent (80–150). */
  uiZoom: number;
  shell: string;
  paletteOpen: boolean;
  /** ⌘P file/symbol/text/terminal quick switcher */
  quickOpen: boolean;
  /** ⌘O project & # session switcher */
  projectPickerOpen: boolean;
  projectPickerInitialQuery: string;
  /** ⌘F find-in-terminal bar on the focused session */
  terminalFindOpen: boolean;
  /** Bumped on every ⌘F so an already-open find bar refocuses its input. */
  terminalFindFocusToken: number;
  /** Dedicated bottom terminal panel open state. */
  terminalDrawerOpen: boolean;
  /** Bottom terminal panel height in px. */
  terminalDrawerHeight: number;
  /** Active terminal session id inside the bottom terminal panel. */
  terminalDrawerActiveId: string | null;
  /** Secondary terminal session id shown side-by-side in the bottom terminal panel. */
  terminalDrawerSplitId?: string | null;
  /** Open terminal tab ids inside the bottom terminal panel, keyed by scope. */
  terminalDrawerTabsByScope: Record<string, string[]>;
  /** ⌘⇧A agent session history palette */
  agentSessionsOpen: boolean;
  /** ⌘⇧S snippet picker */
  snippetsOpen: boolean;
  /** App menu → About */
  aboutOpen: boolean;
  appMode: AppMode;
  settingsPage: SettingsPage;
  splitTree: SplitNode | null;
  /** Session currently open in the ephemeral preview tab slot, or null. */
  previewSessionId: string | null;
  sessions: SessionInfo[];
  /** Soft-removed sessions kept on disk until unarchived or deleted. */
  archivedSessions: SessionInfo[];
  /** Source session id for the hand-off tray; null when closed. */
  handoffSourceId: string | null;
  projects: ProjectInfo[];
  projectGroups: ProjectGroupInfo[];
  paneAnimations: Record<string, AnimateState>;
  /** sessionId → everything the app says its agent is doing (paneAnimations is its status). */
  sessionStates: Record<string, SessionState>;
  /** sessionId → agent CLI source (claude/codex/…) while hooks are active */
  sessionAgents: Record<string, string>;
  /** sessionId → latest attention notice (notify / needs-input) */
  sessionNotices: Record<string, string>;
  /** sessionId → ms timestamp when notice was last set (for jump-unread order) */
  sessionNoticeAt: Record<string, number>;
  /** sessionId → ms timestamp of the last agent status change (sidebar last-activity). */
  sessionActivityAt: Record<string, number>;
  pendingIntent: HookIntent | null;
  suggestText: string | null;
  collapsedProjects: Record<string, boolean>;
  /** Custom keybinding overrides (defaults live in shortcut catalog). */
  keybindings: KeybindingOverrides;
  /** User-defined command snippets. */
  snippets: Snippet[];
  /** Banner when an agent needs input or finishes in the background. Default on. */
  notifyAgent: boolean;
  /** Banner when a long command finishes in the background. Default on. */
  notifyCommand: boolean;
  notifyCommandMinSec: number;
  /** Confirm before quitting while agents are working. Default on. */
  confirmQuitWhileWorking: boolean;
  /** Show live agent activity in the menu bar. Default on. */
  menuBarIcon: boolean;
  /** Live plan usage in the title bar. */
  showLiveUsage: boolean;
  /** System-wide show/hide. Null means Control+`. */
  globalHotkey: KeyChord | null;
  /** System-wide Quick Entry. Null means Option+Space; disabled stores a sentinel via prefs. */
  quickEntryHotkey: KeyChord | null;
  /** When true, the system-wide Quick Entry chord is off. */
  quickEntryHotkeyDisabled: boolean;
  /** Hide sidebar / top / bottom chrome without touching stored open flags. */
  zenMode: boolean;
  /** The chat box glows while the agent works. */
  composerGlow: boolean;
  /** Usage modal open. */
  usageModalOpen: boolean;
  /** Enabled sidebar footer icons. Empty hides the footer. */
  sidebarFooter: SidebarFooterId[];
  /** How the sidebar lists sessions: under projects, by status, or by recency. */
  sidebarGroupBy: SidebarGroupBy;
  /** Every project in one tree, or a project rail beside one project's sessions. */
  sidebarLayout: SidebarLayout;
  /** Project rail width in px (one-project layout). */
  projectRailWidth: number;
  /** How the user arranged the title bar and the bottom bar; null as they come. */
  barLayout: BarLayout | null;
  /** Active right tool panel (session, files, git, extension key) or `"sessions"` when closed. */
  sidebarView: SidebarView;
  /** Which git project fills the right git panel. */
  gitPanel: GitPanelTarget | null;
  /** Project for the right files panel. */
  filesPanel: FilesPanelState | null;
  /** Project for the dedicated browser surface (independent of the right tools panel). */
  browserPanel: BrowserPanelState | null;
  /** File / diff / review overlay covering the split grid. */
  editorOverlay: EditorOverlayState | null;
  /** Open file tabs shown alongside session tabs in the pane tab bar. */
  openFileTabs: OpenFileTab[];
  /** Named panel windows currently undocked (review/diff/browser/session). */
  undockedPanels: Record<string, boolean>;
  /** Multi-selected live session ids (sidebar). */
  selectedSessionIds: string[];
  /** Latest GitHub Release check. Null until the first check finishes. */
  appUpdate: AppUpdateInfo | null;
};

export type FilesPanelState = { projectId: string };

export type BrowserPanelState = { projectId: string };

export type OpenFileTab = {
  id: string;
  projectId: string | null;
  repoPath?: string;
  path: string;
  preview?: boolean;
  pinned?: boolean;
  dirty?: boolean;
  revealLine?: number;
  revealColumn?: number;
  revealToken?: number;
};

export type EditorOverlayState =
  | {
      kind: "file";
      projectId: string | null;
      repoPath?: string;
      path: string;
      revealLine?: number;
      revealColumn?: number;
      revealToken?: number;
    }
  | {
      kind: "diff";
      projectId: string;
      repoPath?: string;
      path: string;
      staged: boolean;
      commit?: string;
      oldPath?: string;
      base?: string;
    }
  | { kind: "review"; projectId: string; repoPath?: string };

export type GitPanelView = "main" | "branches" | "stashes" | "worktrees" | "graph";

export type GitPanelTarget = {
  projectId: string;
  /** Title-bar pane id, or a list host (`project:`, `open-project:`, `session:`, `open-session:`). */
  paneId: string | null;
  view: GitPanelView;
  /** When true, open the pull request panel once the toolkit mounts. */
  openPullRequests?: boolean;
};
