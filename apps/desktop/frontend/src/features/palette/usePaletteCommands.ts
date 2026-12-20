import { useMemo } from "react";
import {
  Activity,
  Archive,
  ArrowDown,
  ArrowUp,
  Bell,
  Bot,
  Brain,
  ClipboardCopy,
  Clock,
  Coffee,
  Columns2,
  Download,
  Eye,
  FileDiff,
  FileSearch,
  Files,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitPullRequest,
  Globe,
  History,
  Info,
  KeyRound,
  Keyboard,
  Maximize2,
  MessageSquare,
  Mic,
  Palette,
  PanelLeft,
  PanelRight,
  Pin,
  PinOff,
  Plus,
  Puzzle,
  RefreshCw,
  Rows2,
  Search,
  Settings,
  Shield,
  Sparkles,
  SquarePen,
  SquareStack,
  Terminal,
  Trash2,
  User,
  Users,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import {
  collectSessionIds,
  listLeaves,
  openProjectPicker,
  openSettings,
  persistUIPrefs,
  toggleZenMode,
  uiStore,
  useUI,
} from "@/store/ui";
import { removeAllUnpinnedTabsInTree } from "@/store/splits";
import { fileTabId, promoteFileTab, toggleFileTabPin } from "@/features/files/open";
import {
  createAgentChat,
  createDefaultAgentChat,
  createDefaultTerminal,
  createTerminal,
  currentScope,
  DEFAULT_SCOPE,
  focusSession,
  isUnbound,
  promotePreviewSession,
} from "@/lib/sessions";
import { errorMessage } from "@/lib/errorMessage";
import { formatChord, shortcutLabelFor, type ShortcutId } from "@/lib/shortcuts";
import { toggleSessionPin } from "@/lib/sessionPin";
import {
  dispatchManageAutomations,
  dispatchNewAutomation,
  dispatchNewBot,
  dispatchNewOrchestrator,
} from "@/lib/workspaceEvents";
import { closeFocused, cycleTerminal, splitFocused } from "@/app/splitActions";
import { switchSessionView } from "@/features/panes/PaneChrome";
import { openNewChat } from "@/features/new-chat/newChatTab";
import { openToolsSidebar, toggleToolsSidebar } from "@/features/sidebar/toolsToggle";
import { requestDeleteSession } from "@/lib/panes";
import {
  openGitToolkit,
  openGitToolkitAt,
  resolveGitTarget,
  runScopedGit,
} from "@/features/git";
import { asStatus } from "@/features/git/types";
import { runManualUpdateCheck } from "@/features/updates";
import { focusedProjectId, insertSnippet, snippetsFor } from "@/lib/snippets";
import {
  executeExtensionCommand,
  listExtensionThemes,
  resolveExtensionIcon,
  useActiveExtensionThemeKey,
  useAppExtensions,
} from "@/features/extensions";
import { applyThemeChoice } from "@/features/extensions/themeChoices";
import { openOrchestratorView } from "@/features/orchestrators/openOrchestratorView";
import { useOrchestratorsData } from "@/features/orchestrators/useOrchestrators";
import { orchestratorHasTab } from "@/lib/workspaceTabs";
import { useBots } from "@/queries";
import {
  CopyLastCommandOutput,
  GetGitStatus,
  KeepAwakeActive,
  SaveLayout,
  SetFocusedSession,
  SetKeepAwake,
  ShowQuickEntry,
} from "../../../wailsjs/go/main/App";
import { WindowReloadApp } from "../../../wailsjs/runtime/runtime";
import {
  BUILTIN_THEMES,
  type BotSummary,
  type PaletteCommand,
  type WorktreePickTarget,
} from "./paletteTypes";

/**
 * Builds the live command list for the command palette. Mounted only while the
 * palette dialog is open so idle workspace updates never recompute commands.
 */
export function usePaletteCommands(
  onPickWorktree: (target: WorktreePickTarget) => void,
): PaletteCommand[] {
  const snippets = useUI((s) => s.snippets);
  const theme = useUI((s) => s.theme);
  const keybindings = useUI((s) => s.keybindings);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const focusedPaneId = useUI((s) => s.focusedPaneId);
  const splitTree = useUI((s) => s.splitTree);
  const editorOverlay = useUI((s) => s.editorOverlay);
  const openFileTabs = useUI((s) => s.openFileTabs);
  const previewSessionId = useUI((s) => s.previewSessionId);
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const activeScope = useUI((s) => s.activeScope);
  const extensions = useAppExtensions();
  const activeExtThemeKey = useActiveExtensionThemeKey();
  const { orchestrators } = useOrchestratorsData();
  const { data: botsData } = useBots();
  const bots = useMemo(() => ((botsData as BotSummary[]) || []).slice(), [botsData]);

  const focusedSession = useMemo(
    () => sessions.find((s) => s.id === focusedSessionId) ?? null,
    [sessions, focusedSessionId],
  );
  const activeFileTab = useMemo(() => {
    if (editorOverlay?.kind !== "file") return null;
    const id = fileTabId(editorOverlay);
    return openFileTabs.find((t) => t.id === id) ?? null;
  }, [editorOverlay, openFileTabs]);
  const hasProject = projects.length > 0;
  const activeProjectId = useMemo(() => {
    if (focusedSession && !isUnbound(focusedSession.projectId)) return focusedSession.projectId;
    if (activeScope && !isUnbound(activeScope) && projects.some((p) => p.id === activeScope)) {
      return activeScope;
    }
    return projects[0]?.id ?? null;
  }, [focusedSession, activeScope, projects]);

  return useMemo<PaletteCommand[]>(() => {
    const key = (id: ShortcutId) => shortcutLabelFor(id, keybindings);

    const resolveProjectId = () => {
      const target = resolveGitTarget();
      const scope = currentScope();
      return target?.projectId || (scope !== DEFAULT_SCOPE ? scope : "") || projects[0]?.id || "";
    };

    return [
      // ── Navigation & Pickers ──────────────────────────────────────────────
      {
        id: "quick-open",
        label: "Quick Open File",
        group: "Navigation",
        icon: FileSearch,
        hotkey: key("quickOpen"),
        keywords: ["file", "find", "symbol", "search", "goto", "terminals"],
        pinned: true,
        run: () => {
          uiStore.set({ quickOpen: true, paletteOpen: false, agentSessionsOpen: false, snippetsOpen: false });
        },
      },
      {
        id: "project-picker",
        label: "Switch Project",
        group: "Project",
        icon: FolderOpen,
        hotkey: key("projectPicker"),
        keywords: ["open", "workspace", "folder", "repo"],
        available: hasProject,
        pinned: true,
        run: () => openProjectPicker(""),
      },
      {
        id: "session-picker",
        label: "Switch Session",
        group: "Session",
        icon: Terminal,
        hotkey: key("sessionPicker"),
        keywords: ["terminal", "chat", "jump", "goto"],
        available: sessions.length > 0,
        pinned: true,
        run: () => openProjectPicker("#"),
      },
      {
        id: "new-chat",
        label: "New",
        group: "Session",
        icon: SquarePen,
        hotkey: key("newChat"),
        keywords: ["session", "orchestrator", "automation", "bot", "prompt", "start"],
        pinned: true,
        run: () => openNewChat(),
      },
      {
        id: "new-session",
        label: "New Session",
        group: "Session",
        icon: Plus,
        hotkey: key("newTerminal"),
        keywords: ["agent", "chat", "create"],
        pinned: true,
        run: async () => {
          await createDefaultAgentChat();
        },
      },
      {
        id: "settings",
        label: "Settings",
        group: "Workspace",
        icon: Settings,
        hotkey: key("openSettings"),
        keywords: ["preferences", "config", "options"],
        pinned: true,
        run: () => openSettings("appearance"),
      },
      {
        id: "settings-shortcuts",
        label: "Keyboard Shortcuts",
        group: "Workspace",
        icon: Keyboard,
        hotkey: key("openShortcuts"),
        keywords: ["hotkeys", "keybindings", "keys", "cheatsheet"],
        pinned: true,
        run: () => openSettings("shortcuts"),
      },

      // ── Workspace ─────────────────────────────────────────────────────────
      {
        id: "files-panel",
        label: "Show Files",
        group: "Workspace",
        icon: Files,
        hotkey: key("filesPanel"),
        keywords: ["explorer", "tree", "sidebar"],
        available: hasProject,
        run: async () => {
          const { openFilesPanel } = await import("@/features/files");
          const projectId = resolveProjectId();
          if (!projectId) {
            toast.error("Open a project first");
            return;
          }
          openFilesPanel(projectId);
        },
      },
      {
        id: "git-open",
        label: "Show Git",
        group: "Workspace",
        icon: GitBranch,
        hotkey: key("gitToolkit"),
        keywords: ["source control", "changes", "toolkit", "diff"],
        available: hasProject,
        run: async () => {
          await openGitToolkit();
        },
      },
      {
        id: "session-details",
        label: "Show Session Details",
        group: "Workspace",
        icon: SquareStack,
        hotkey: key("sessionInspector"),
        keywords: ["inspector", "environment", "connectors", "changes"],
        available: Boolean(focusedSessionId),
        run: () => openToolsSidebar("session"),
      },
      {
        id: "browser-panel",
        label: "New Browser Tab",
        group: "Workspace",
        icon: Globe,
        hotkey: key("browserPanel"),
        keywords: ["web", "preview", "localhost"],
        run: async () => {
          const { openBrowserPanel } = await import("@/features/browser");
          const projectId = resolveProjectId() || DEFAULT_SCOPE;
          openBrowserPanel(projectId);
        },
      },
      {
        id: "toggle-sidebar",
        label: "Toggle Sidebar",
        group: "Workspace",
        icon: PanelLeft,
        hotkey: key("toggleSidebar"),
        keywords: ["left", "navigation", "hide", "show"],
        run: async () => {
          uiStore.set({ sidebarOpen: !uiStore.get().sidebarOpen });
          await persistUIPrefs();
        },
      },
      {
        id: "toggle-tools-panel",
        label: "Toggle Right Tools Panel",
        group: "Workspace",
        icon: PanelRight,
        hotkey: key("toggleToolsSidebar"),
        keywords: ["right", "sidebar", "files", "git"],
        run: () => toggleToolsSidebar(),
      },
      {
        id: "zen-mode",
        label: "Toggle Zen Mode",
        group: "Workspace",
        icon: Maximize2,
        hotkey: key("toggleZenMode"),
        keywords: ["focus", "distraction", "fullscreen"],
        run: () => toggleZenMode(),
      },
      {
        id: "keep-awake",
        label: "Toggle Keep Awake",
        group: "Workspace",
        icon: Coffee,
        hotkey: key("keepAwake"),
        keywords: ["caffeine", "sleep", "prevent"],
        run: async () => {
          const on = !(await KeepAwakeActive());
          await SetKeepAwake(on);
          toast.message(on ? "Keeping this machine awake" : "Sleep allowed again");
        },
      },
      {
        id: "toggle-dictation",
        label: "Toggle Voice Dictation",
        group: "Workspace",
        icon: Mic,
        hotkey: key("toggleDictation"),
        keywords: ["speech", "microphone", "voice"],
        run: async () => {
          const { toggleDictation } = await import("@/features/dictation");
          await toggleDictation();
        },
      },
      {
        id: "usage",
        label: "Usage",
        group: "Workspace",
        icon: Activity,
        hotkey: key("openUsage"),
        keywords: ["tokens", "limits", "quota", "billing"],
        run: () => uiStore.set({ usageModalOpen: true }),
      },
      {
        id: "quick-entry",
        label: "Quick Entry",
        group: "Workspace",
        icon: Sparkles,
        keywords: ["prompt", "launcher", "floating"],
        run: async () => {
          await ShowQuickEntry();
        },
      },
      {
        id: "check-updates",
        label: "Check for Updates",
        group: "Workspace",
        icon: Download,
        keywords: ["upgrade", "version", "release"],
        run: async () => {
          await runManualUpdateCheck();
        },
      },
      {
        id: "settings-updates",
        label: "Settings: Updates",
        group: "Workspace",
        icon: Download,
        keywords: ["version", "release"],
        run: () => openSettings("updates"),
      },
      {
        id: "reload-window",
        label: "Reload Window",
        group: "Workspace",
        icon: RefreshCw,
        keywords: ["refresh", "restart"],
        run: () => WindowReloadApp(),
      },

      // ── Project ───────────────────────────────────────────────────────────
      {
        id: "add-project",
        label: "New Project",
        group: "Project",
        icon: FolderPlus,
        keywords: ["add", "folder", "open", "repository"],
        run: async () => {
          const { addProjectFolder } = await import("@/lib/menuActions");
          await addProjectFolder();
        },
      },
      {
        id: "new-worktree-term",
        label: "New Worktree",
        group: "Project",
        icon: FolderGit2,
        keywords: ["git", "branch", "terminal", "isolated"],
        available: Boolean(activeProjectId),
        run: async () => {
          const project = uiStore.get().projects.find((p) => p.id === activeProjectId);
          if (!project) {
            toast.error("Open a project first");
            return;
          }
          const st = asStatus(await GetGitStatus(project.path));
          if (!st?.isRepo) {
            toast.error("Not a git repository");
            return;
          }
          onPickWorktree({ id: project.id, path: project.path });
        },
      },
      {
        id: "reveal-project",
        label: "Reveal Project Folder",
        group: "Project",
        icon: FolderOpen,
        hotkey: key("revealProject"),
        keywords: ["finder", "explorer", "directory"],
        available: Boolean(activeProjectId),
        run: async () => {
          const { revealActiveProject } = await import("@/lib/menuActions");
          await revealActiveProject();
        },
      },
      {
        id: "agent-sessions",
        label: "Open Session History",
        group: "Project",
        icon: History,
        hotkey: key("agentSessions"),
        keywords: ["resume", "past", "conversations", "agent"],
        run: () => {
          uiStore.set({ agentSessionsOpen: true, paletteOpen: false, quickOpen: false, snippetsOpen: false });
        },
      },
      {
        id: "review-changes",
        label: "Review Changes",
        group: "Project",
        icon: FileDiff,
        hotkey: key("changesReview"),
        keywords: ["diff", "git", "code review"],
        available: hasProject,
        run: async () => {
          const { openChangesReview } = await import("@/features/files");
          const projectId = resolveProjectId();
          if (!projectId) {
            toast.error("Open a project first");
            return;
          }
          openChangesReview(projectId);
        },
      },

      // ── Git ───────────────────────────────────────────────────────────────
      {
        id: "git-switch",
        label: "Git: Switch Branch",
        group: "Git",
        icon: GitBranch,
        keywords: ["checkout", "branch", "create"],
        available: hasProject,
        run: async () => {
          await openGitToolkit("branches");
        },
      },
      {
        id: "git-fetch",
        label: "Git: Fetch",
        group: "Git",
        icon: GitBranch,
        keywords: ["remote", "sync"],
        available: hasProject,
        run: async () => {
          await runScopedGit("fetch");
        },
      },
      {
        id: "git-pull",
        label: "Git: Pull",
        group: "Git",
        icon: GitBranch,
        keywords: ["remote", "sync", "download"],
        available: hasProject,
        run: async () => {
          await runScopedGit("pull");
        },
      },
      {
        id: "git-push",
        label: "Git: Push",
        group: "Git",
        icon: GitBranch,
        keywords: ["remote", "upload", "publish"],
        available: hasProject,
        run: async () => {
          await runScopedGit("push");
        },
      },
      {
        id: "git-stash",
        label: "Git: Stash",
        group: "Git",
        icon: Archive,
        keywords: ["save", "changes"],
        available: hasProject,
        run: async () => {
          await runScopedGit("stash");
        },
      },
      {
        id: "git-stash-pop",
        label: "Git: Pop Stash",
        group: "Git",
        icon: Archive,
        keywords: ["apply", "restore"],
        available: hasProject,
        run: async () => {
          await runScopedGit("stash-pop");
        },
      },
      {
        id: "git-stashes",
        label: "Git: Stashes",
        group: "Git",
        icon: Archive,
        keywords: ["list", "saved"],
        available: hasProject,
        run: async () => {
          await openGitToolkit("stashes");
        },
      },
      {
        id: "git-worktrees",
        label: "Git: Worktrees",
        group: "Git",
        icon: FolderGit2,
        keywords: ["branches", "checkout"],
        available: hasProject,
        run: async () => {
          await openGitToolkit("worktrees");
        },
      },
      {
        id: "git-pull-requests",
        label: "Git: Pull Requests",
        group: "Git",
        icon: GitPullRequest,
        hotkey: key("pullRequests"),
        keywords: ["pr", "github", "review"],
        available: hasProject,
        run: async () => {
          const target = resolveGitTarget("main");
          if (!target) {
            toast.error("No git project");
            return;
          }
          await openGitToolkitAt({ ...target, openPullRequests: true });
        },
      },

      // ── Session & Terminal ────────────────────────────────────────────────
      {
        id: "new-session-scope",
        label: "New Session in Current Project",
        group: "Session",
        icon: Plus,
        hotkey: key("newTerminalInProject"),
        keywords: ["agent", "chat", "project"],
        run: async () => {
          const scope = currentScope();
          if (scope === DEFAULT_SCOPE) await createDefaultAgentChat();
          else await createAgentChat(scope);
        },
      },
      {
        id: "new-term",
        label: "New Terminal",
        group: "Session",
        icon: Terminal,
        hotkey: key("toggleTerminal"),
        keywords: ["shell", "zsh", "bash", "cli"],
        run: async () => {
          await createDefaultTerminal();
        },
      },
      {
        id: "new-term-scope",
        label: "New Terminal in Current Project",
        group: "Session",
        icon: Terminal,
        hotkey: key("newPlainTerminal"),
        keywords: ["shell", "cli", "project"],
        available: Boolean(activeProjectId),
        run: async () => {
          const scope = currentScope();
          if (scope === DEFAULT_SCOPE) await createDefaultTerminal();
          else await createTerminal(scope);
        },
      },
      {
        id: "toggle-session-view",
        label: "Switch Between Chat and Terminal View",
        group: "Session",
        icon: MessageSquare,
        hotkey: key("toggleChat"),
        keywords: ["cli", "chat", "mode", "view"],
        available: Boolean(focusedSessionId),
        run: async () => {
          const st = uiStore.get();
          const id = st.focusedSessionId;
          if (!id) {
            toast.message("Focus a session first");
            return;
          }
          const sess = st.sessions.find((s) => s.id === id);
          await switchSessionView(id, sess?.view === "chat" ? "cli" : "chat");
        },
      },
      {
        id: "pin-active-session",
        label: focusedSession?.pinned ? "Unpin Active Session" : "Pin Active Session",
        group: "Session",
        icon: focusedSession?.pinned ? PinOff : Pin,
        keywords: ["keep", "tab", "favorite", "top"],
        available: Boolean(focusedSession),
        run: async () => {
          if (focusedSession) await toggleSessionPin(focusedSession.id);
        },
      },
      {
        id: "jump-unread",
        label: "Jump to Unread Agent",
        group: "Session",
        icon: Bell,
        hotkey: key("jumpUnread"),
        keywords: ["attention", "waiting", "notification"],
        run: async () => {
          const { jumpToUnread } = await import("@/lib/jumpUnread");
          if (!jumpToUnread()) toast.message("No unread agent sessions");
        },
      },
      {
        id: "find-in-terminal",
        label: "Find in Session",
        group: "Session",
        icon: Search,
        hotkey: key("findInTerminal"),
        keywords: ["search", "scrollback"],
        available: Boolean(focusedSessionId),
        run: () => {
          void import("@/lib/findController").then(({ triggerAppFind }) => {
            if (!triggerAppFind({ dedupMs: 0 })) {
              toast.message("Focus a session first");
            }
          });
        },
      },
      {
        id: "copy-last-output",
        label: "Copy Last Command Output",
        group: "Session",
        icon: ClipboardCopy,
        hotkey: key("copyLastOutput"),
        keywords: ["clipboard", "terminal"],
        available: Boolean(focusedSessionId),
        run: async () => {
          const id = uiStore.get().focusedSessionId;
          if (!id) {
            toast.error("No focused session");
            return;
          }
          try {
            await CopyLastCommandOutput(id);
            toast.message("Copied last command output");
          } catch (e) {
            toast.error(errorMessage(e, "No command output yet"));
          }
        },
      },
      {
        id: "prev-command",
        label: "Previous Command",
        group: "Session",
        icon: ArrowUp,
        hotkey: key("prevCommand"),
        keywords: ["prompt", "scroll", "jump"],
        available: Boolean(focusedSessionId),
        run: async () => {
          const id = uiStore.get().focusedSessionId;
          if (id) {
            const { jumpSessionCommand } = await import("@/features/terminal/sessionTerminals");
            jumpSessionCommand(id, -1);
          }
        },
      },
      {
        id: "next-command",
        label: "Next Command",
        group: "Session",
        icon: ArrowDown,
        hotkey: key("nextCommand"),
        keywords: ["prompt", "scroll", "jump"],
        available: Boolean(focusedSessionId),
        run: async () => {
          const id = uiStore.get().focusedSessionId;
          if (id) {
            const { jumpSessionCommand } = await import("@/features/terminal/sessionTerminals");
            jumpSessionCommand(id, 1);
          }
        },
      },
      {
        id: "rename-terminal",
        label: "Rename Active Session",
        group: "Session",
        icon: Terminal,
        hotkey: key("renameTerminal"),
        keywords: ["title", "label"],
        available: Boolean(focusedSessionId),
        run: async () => {
          const { renameFocusedTerminal } = await import("@/lib/menuActions");
          renameFocusedTerminal();
        },
      },
      {
        id: "delete-session",
        label: "Delete Focused Session",
        group: "Session",
        icon: Trash2,
        hotkey: key("deleteTerminal"),
        keywords: ["kill", "remove", "close"],
        available: Boolean(focusedSessionId),
        run: async () => {
          const { focusedSessionId: id } = uiStore.get();
          if (!id) return;
          await requestDeleteSession(id);
        },
      },

      // ── Tabs / Panes ──────────────────────────────────────────────────────
      {
        id: "split-right",
        label: "Split Right",
        group: "Tabs",
        icon: Columns2,
        hotkey: key("splitRight"),
        keywords: ["pane", "horizontal", "side"],
        available: Boolean(focusedSessionId),
        run: async () => splitFocused("horizontal"),
      },
      {
        id: "split-down",
        label: "Split Down",
        group: "Tabs",
        icon: Rows2,
        hotkey: key("splitDown"),
        keywords: ["pane", "vertical", "below"],
        available: Boolean(focusedSessionId),
        run: async () => splitFocused("vertical"),
      },
      {
        id: "next-terminal",
        label: "Next Session",
        group: "Tabs",
        icon: ArrowDown,
        hotkey: key("cycleTerminalNext"),
        keywords: ["tab", "cycle", "switch"],
        available: sessions.length > 1,
        run: async () => cycleTerminal(1),
      },
      {
        id: "prev-terminal",
        label: "Previous Session",
        group: "Tabs",
        icon: ArrowUp,
        hotkey: key("cycleTerminalPrev"),
        keywords: ["tab", "cycle", "switch"],
        available: sessions.length > 1,
        run: async () => cycleTerminal(-1),
      },
      {
        id: "pin-active-tab",
        label: activeFileTab
          ? activeFileTab.pinned
            ? "Unpin Active Tab"
            : "Pin Active Tab"
          : focusedSession?.pinned
            ? "Unpin Active Tab"
            : "Pin Active Tab",
        group: "Tabs",
        icon: (activeFileTab ? activeFileTab.pinned : focusedSession?.pinned) ? PinOff : Pin,
        keywords: ["pin", "unpin", "tab", "keep", "lock"],
        available: Boolean(activeFileTab || focusedSession),
        run: async () => {
          if (activeFileTab) {
            toggleFileTabPin(activeFileTab.id);
            return;
          }
          if (focusedSession) await toggleSessionPin(focusedSession.id);
        },
      },
      {
        id: "keep-tab-open",
        label: "Keep Preview Tab Open",
        group: "Tabs",
        icon: Pin,
        hotkey: key("keepTabOpen"),
        keywords: ["preview", "permanent", "keep", "tab"],
        available: Boolean(
          activeFileTab?.preview ||
            (focusedSessionId && previewSessionId === focusedSessionId),
        ),
        run: () => {
          if (activeFileTab) {
            promoteFileTab(activeFileTab.id);
            return;
          }
          if (focusedSessionId) promotePreviewSession(focusedSessionId);
        },
      },
      {
        id: "close-pane",
        label: "Close Active Tab",
        group: "Tabs",
        icon: X,
        hotkey: key("closePane"),
        keywords: ["pane", "close"],
        available: Boolean(editorOverlay || (focusedPaneId && splitTree)),
        run: async () => {
          await closeFocused();
        },
      },
      {
        id: "close-all-panes",
        label: "Close All Tabs",
        group: "Tabs",
        icon: XCircle,
        keywords: ["panes", "clear", "workspace"],
        available: Boolean(splitTree),
        run: async () => {
          const cur = uiStore.get();
          if (!cur.splitTree) return;
          const pinnedIds = new Set(cur.sessions.filter((s) => s.pinned).map((s) => s.id));
          const next = removeAllUnpinnedTabsInTree(cur.splitTree, pinnedIds);
          const leaves = listLeaves(next);
          const kept =
            (cur.focusedPaneId && leaves.find((l) => l.id === cur.focusedPaneId)) ||
            leaves[0] ||
            null;
          const remaining = new Set(collectSessionIds(next));
          const nextPreview =
            cur.previewSessionId && remaining.has(cur.previewSessionId)
              ? cur.previewSessionId
              : null;
          uiStore.set({
            splitTree: next,
            previewSessionId: nextPreview,
            focusedPaneId: kept?.id ?? null,
            focusedSessionId: kept?.sessionId ?? null,
          });
          if (kept?.sessionId) void SetFocusedSession(kept.sessionId);
          await SaveLayout(currentScope(), (next || { type: "" }) as never);
        },
      },

      // ── Agents, Orchestrators, Bots & Automations ─────────────────────────────────
      {
        id: "new-orchestrator",
        label: "New Orchestrator",
        group: "Agents",
        icon: Users,
        keywords: ["task", "multi-agent", "lead", "crew"],
        run: () => dispatchNewOrchestrator(resolveProjectId()),
      },
      ...orchestrators.map<PaletteCommand>((orchestrator) => ({
        id: `orchestrator-${orchestrator.id}`,
        label: `Orchestrator · ${orchestrator.title}`,
        group: "Agents",
        icon: Users,
        detail: orchestrator.status,
        keywords: ["orchestrator", "task", "lead", orchestrator.title],
        available: orchestratorHasTab(orchestrator),
        run: () => openOrchestratorView(orchestrator.id, orchestrator.projectId || ""),
      })),
      {
        id: "new-bot",
        label: "New Bot",
        group: "Agents",
        icon: Bot,
        keywords: ["assistant", "daemon", "create"],
        run: () => dispatchNewBot(),
      },
      ...bots.map<PaletteCommand>((bot) => ({
        id: `bot-${bot.id}`,
        label: `Bot · ${bot.name}`,
        group: "Bots",
        icon: Bot,
        detail: bot.purpose ? bot.purpose.slice(0, 48) : undefined,
        keywords: ["bot", bot.name, bot.purpose || ""],
        available: Boolean(bot.sessionId),
        run: async () => {
          if (bot.sessionId) await focusSession(bot.sessionId);
        },
      })),
      {
        id: "bot-bubbles",
        label: "Toggle Bot Bubbles",
        group: "Bots",
        icon: Eye,
        hotkey: key("toggleBotBubbles"),
        keywords: ["overlay", "floating", "desktop"],
        run: async () => {
          const { ToggleBotBubbles } = await import("@/features/bot-overlay/botOverlayApi");
          await ToggleBotBubbles();
        },
      },
      {
        id: "new-automation",
        label: "New Automation",
        group: "Agents",
        icon: Clock,
        hotkey: key("newAutomation"),
        keywords: ["schedule", "cron", "recurring", "prompt"],
        run: () => dispatchNewAutomation(resolveProjectId() || undefined),
      },
      {
        id: "manage-automations",
        label: "Automations",
        group: "Agents",
        icon: Clock,
        keywords: ["schedule", "cron", "manage"],
        run: () => dispatchManageAutomations(resolveProjectId() || undefined),
      },
      {
        id: "settings-memory",
        label: "Settings: Memory",
        group: "Agents",
        icon: Brain,
        keywords: ["agent", "context"],
        run: () => openSettings("memory"),
      },
      {
        id: "settings-instructions",
        label: "Settings: Instructions",
        group: "Agents",
        icon: Info,
        keywords: ["system prompt", "rules", "agent"],
        run: () => openSettings("instructions"),
      },
      {
        id: "settings-permissions",
        label: "Settings: Permissions",
        group: "Agents",
        icon: Shield,
        keywords: ["approval", "security", "access"],
        run: () => openSettings("permissions"),
      },
      {
        id: "settings-account",
        label: "Settings: Account",
        group: "Workspace",
        icon: User,
        keywords: ["profile", "login", "auth"],
        run: () => openSettings("account"),
      },

      // ── Quick Commands / Snippets ─────────────────────────────────────────
      {
        id: "insert-snippet",
        label: "Insert Quick Command",
        group: "Quick Commands",
        icon: Zap,
        hotkey: key("snippetPalette"),
        keywords: ["snippet", "macro", "command", "run"],
        run: () => {
          uiStore.set({ snippetsOpen: true, paletteOpen: false, quickOpen: false, agentSessionsOpen: false });
        },
      },
      {
        id: "settings-snippets",
        label: "Manage Quick Commands",
        group: "Quick Commands",
        icon: KeyRound,
        keywords: ["snippets", "settings", "edit"],
        run: () => openSettings("snippets"),
      },
      ...snippetsFor(snippets, focusedProjectId()).map<PaletteCommand>((snippet) => ({
        id: `snippet-${snippet.id}`,
        label: snippet.name,
        group: "Quick Commands",
        icon: Zap,
        hotkey: snippet.chord ? formatChord(snippet.chord) : undefined,
        detail: snippet.keyword || undefined,
        keywords: ["snippet", "command", snippet.keyword || "", snippet.body],
        run: async () => {
          await insertSnippet(snippet);
        },
      })),

      // ── Built-in Themes ───────────────────────────────────────────────────
      ...BUILTIN_THEMES.map<PaletteCommand>((t) => ({
        id: `theme-${t.id}`,
        label: t.label,
        group: "Theme",
        icon: Palette,
        detail: !activeExtThemeKey && theme === t.id ? "Current" : undefined,
        keywords: t.keywords,
        run: () => applyThemeChoice(t.id),
      })),

      // ── Extension Themes ──────────────────────────────────────────────────
      ...listExtensionThemes(extensions).map<PaletteCommand>((extTheme) => ({
        id: `extension-theme-${extTheme.key}`,
        label: `Theme: ${extTheme.label}`,
        group: "Theme",
        icon: Palette,
        detail: activeExtThemeKey === extTheme.key ? "Current" : extTheme.extensionName,
        keywords: ["theme", "extension", extTheme.extensionName],
        run: () => applyThemeChoice(extTheme.key),
      })),

      // ── Extension Contributed Commands ────────────────────────────────────
      ...extensions
        .filter((ext) => ext.enabled)
        .flatMap((ext) =>
          (ext.contributes?.commands || []).map<PaletteCommand>((cmd) => ({
            id: `extension-${ext.id}-${cmd.id}`,
            label: cmd.title,
            group: ext.name,
            icon: resolveExtensionIcon(cmd.icon),
            hotkey: cmd.keybinding,
            keywords: [ext.name, "extension", cmd.id],
            run: () => executeExtensionCommand(ext, cmd),
          })),
        ),
      {
        id: "app-extensions-manage",
        label: "App Extensions: Manage",
        group: "Extensions",
        icon: Puzzle,
        keywords: ["extension", "plugin", "addon", "install", "marketplace"],
        run: () => openSettings("extensions"),
      },
    ];
  }, [
    keybindings,
    projects,
    sessions,
    focusedSession,
    focusedSessionId,
    focusedPaneId,
    splitTree,
    editorOverlay,
    activeFileTab,
    previewSessionId,
    hasProject,
    activeProjectId,
    snippets,
    theme,
    activeExtThemeKey,
    extensions,
    orchestrators,
    bots,
    onPickWorktree,
  ]);
}
