import type { Snippet } from "@/lib/snippets";
import type { KeybindingOverrides } from "@/lib/shortcuts/types";
import type { SessionSelection } from "@/lib/selectionRules";
import type { SidebarPlaces } from "@/lib/sidebarRoom";
import type { SidebarGroupBy, SidebarLayout } from "./defaults";
import type { BarLayout } from "@/features/bars/barLayout";

export type { SidebarGroupBy, SidebarLayout } from "./defaults";

export type ThemeMode = "system" | "dark" | "modern-dark" | "high-contrast" | "light";

export const THEME_MODES: ThemeMode[] = ["system", "dark", "modern-dark", "high-contrast", "light"];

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
  | "general"
  | "appearance"
  | "terminal"
  | "browser"
  | "agent"
  | "mcp"
  | "shortcuts"
  | "snippets"
  | "worktrees"
  | "extensions"
  | "memory"
  | "orchestrators"
  | "instructions"
  | "permissions"
  | "account"
  | "machines"
  | "updates";
export type AppMode = "workspace" | "settings" | "setup";
export type SidebarFooterId = "palette" | "agent" | "theme" | "settings";


/**
 * Active right tool panel. `"sessions"` means the right panel is closed;
 * the left sidebar always shows the projects/sessions hierarchy.
 * `"session"` opens the session inspector on the right.
 */
export type SidebarView = "sessions" | "session" | "files" | "git" | "browser" | string;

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
  /** The worktree it works in; unset in the project's own checkout. */
  worktree?: string;
  pinned?: boolean;
  /** ISO start time — sidebar sorts oldest → newest. */
  createdAt?: string;
  /** agent | terminal; empty means terminal. */
  kind?: string;
  /** cli | chat; empty means cli. */
  view?: SessionView;
  adapterId?: string;
  /** Which of that agent's accounts it runs on; unset is the agent's own login. */
  accountId?: string;
  parentSessionId?: string;
  createdBy?: string;
  /** Set on a bot's own conversation. */
  botId?: string;
  /** What a bot started in a project, and whether the bot still holds it. */
  botRun?: BotRun;
  /** The bot that has it to itself: a worker, or what it runs in a project. */
  keptBy?: string;
  agentCli?: string;
  /** The user's place for it in its project (1 first); unset follows the placed ones. */
  sortOrder?: number;
  /** The app extension that started it, if one did. */
  extensionId?: string;
  /** An extension's background run: listed under the extension, not with the user's sessions. */
  background?: boolean;
  /** Work another session gave this one, and how that stands. */
  delegated?: DelegatedTask;
  /** Set while its agent waits for a usage limit to reset; the app carries it on then. */
  limitResume?: LimitResume;
};

export type BotRun = { botId: string; readOnly: boolean };

export type DelegatedTask = {
  /** The session that gave it, and is told what comes of it. */
  by: string;
  status: "working" | "done" | "failed" | "stopped";
  startedAt: number;
  endedAt?: number;
  /** How its result opens, or what went wrong. */
  summary?: string;
};

/** When the limit resets (epoch ms), and the notice in the chat that said so. */
export type LimitResume = { at: number; itemId?: string };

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
  /** The machine it is on; unset for this computer. */
  machine?: string;
  worktreeSetup?: string;
  worktreeCleanup?: string;
  worktreeShared?: string;
};

export type ProjectGroupInfo = {
  id: string;
  name: string;
  createdAt?: string;
  /** Set when it is a machine, with what is on it. */
  machine?: string;
};

export type HookIntent = {
  id: string;
  hookId: string;
  sessionId: string;
  type: string;
  payload: Record<string, unknown>;
};

/** Words to find in a session's conversation, and the text around them in the message meant. */
export type ChatJump = { sessionId: string; text: string; near: string };

export type UIState = {
  /** False until config is read so first-run setup can replace the workspace without a flash. */
  uiReady: boolean;
  sidebarOpen: boolean;
  sidebarWidth: number;
  /** Which sidebars the window has room for (lib/sidebars); open or not is `sidebarOpen` and `sidebarView`. */
  sidebars: SidebarPlaces;
  /** Right tools panel width in px, kept on this device. */
  toolsWidth: number;
  activeScope: string;
  /** The worktree picked in the active project, as a checkout id (lib/checkout); null for the project's own folder. */
  activeCheckout: string | null;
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
  /** The bottom terminal panel's group last worked in. */
  terminalDrawerPaneId: string | null;
  /** The bottom terminal panel's groups and their open tabs, by scope: null with every tab closed, unset before the first is. */
  terminalDrawerLayouts: Record<string, SplitNode | null>;
  /** ⌘⇧A agent session history palette */
  agentSessionsOpen: boolean;
  /** Search in what was said in every session */
  sessionSearchOpen: boolean;
  /** What that search found in a chat, for the chat to show once it is open. */
  chatJump: ChatJump | null;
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
  /** Orchestrator or schedule tab id → its project id ("" for Home), from the live lists. */
  workspaceTabProjects: Record<string, string>;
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
  /** Carry every chat on when the usage limit that stopped it resets. Default off. */
  resumeAfterLimit: boolean;
  /** Show live agent activity in the menu bar. Default on. */
  menuBarIcon: boolean;
  /** Bots with a floating face may show it. Default on. */
  botBubbles: boolean;
  /** Hide sidebar / top / bottom chrome without touching stored open flags. */
  zenMode: boolean;
  /** The chat box glows while the agent works. */
  composerGlow: boolean;
  /** The title bar shows live provider limits. */
  showLiveUsage: boolean;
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
  /** Tab id → what is known of an open file, diff, review or pull request tab beyond its id. */
  tabStates: Record<string, TabState>;
  /** The session that was last in front: still the one worked with while a file or diff is. */
  lastSessionId: string | null;
  /** Panel windows on screen, by key (browser, session:<id>, tab:<id>…). */
  undockedPanels: Record<string, boolean>;
  /** The sidebar rows selected, to act on several at once (lib/sessionSelection). */
  selection: SessionSelection;
  /** Latest GitHub Release check. Null until the first check finishes. */
};

export type FilesPanelState = { projectId: string };

/** Where a file was asked to open; a new token asks for the same place again. */
export type TabReveal = { line: number; column?: number; token?: number };

export type TabState = {
  /** Only being looked at: the next one opened that way takes its place. */
  preview?: boolean;
  pinned?: boolean;
  reveal?: TabReveal;
  /** A file that can be shown rendered, shown as text. */
  source?: boolean;
  /** A diff in one column or two; unset goes by the window's width. */
  sideBySide?: boolean;
};

export type GitPanelView = "main" | "branches" | "worktrees";

export type GitPanelTarget = {
  projectId: string;
  /** Title-bar pane id, or a list host (`project:`, `open-project:`, `session:`, `open-session:`). */
  paneId: string | null;
  view: GitPanelView;
};
