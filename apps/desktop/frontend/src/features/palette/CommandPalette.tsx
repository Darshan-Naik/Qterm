import { useEffect, useMemo, useState } from "react";
import { Command } from "cmdk";
import {
  uiStore,
  useUI,
  applyTheme,
  persistUIPrefs,
  openSettings,
} from "@/store/ui";
import {
  createAgentChat,
  createDefaultAgentChat,
  createTerminal,
  createDefaultTerminal,
  currentScope,
  DEFAULT_SCOPE,
} from "@/lib/sessions";
import { splitFocused } from "@/app/splitActions";
import { switchSessionView } from "@/features/panes/PaneChrome";
import { toggleToolsSidebar } from "@/features/sidebar/toolsToggle";
import { closePane, requestDeleteSession } from "@/lib/panes";
import {
  GitWorktreePicker,
  openGitToolkit,
  openGitToolkitAt,
  resolveGitTarget,
  runScopedGit,
} from "@/features/git";
import { asStatus } from "@/features/git/types";
import { toast } from "sonner";
import {
  CopyLastCommandOutput,
  GetGitStatus,
  SaveTheme,
} from "../../../wailsjs/go/main/App";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { runManualUpdateCheck } from "@/features/updates";
import { focusedProjectId, insertSnippet, snippetsFor } from "@/lib/snippets";

export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen);
  const snippets = useUI((s) => s.snippets);
  const [q, setQ] = useState("");
  const [worktreePick, setWorktreePick] = useState<{
    id: string;
    path: string;
  } | null>(null);

  useEffect(() => {
    if (!open) setQ("");
  }, [open]);

  const actions = useMemo(
    () => [
      {
        id: "quick-open",
        label: "Quick open files and terminals",
        run: async () => {
          uiStore.set({ quickOpen: true, paletteOpen: false, agentSessionsOpen: false, snippetsOpen: false });
        },
      },
      {
        id: "agent-sessions",
        label: "Resume agent session",
        run: async () => {
          uiStore.set({ agentSessionsOpen: true, paletteOpen: false, quickOpen: false, snippetsOpen: false });
        },
      },
      {
        id: "jump-unread",
        label: "Jump to unread agent",
        run: async () => {
          const { jumpToUnread } = await import("@/lib/jumpUnread");
          if (!jumpToUnread()) toast.message("No unread agent terminals");
        },
      },
      {
        id: "insert-snippet",
        label: "Insert snippet",
        run: async () => {
          uiStore.set({ snippetsOpen: true, paletteOpen: false, quickOpen: false, agentSessionsOpen: false });
        },
      },
      {
        id: "settings-snippets",
        label: "Settings: Snippets",
        run: async () => openSettings("snippets"),
      },
      {
        id: "git-open",
        label: "Git: Open toolkit",
        run: async () => {
          await openGitToolkit();
        },
      },
      {
        id: "git-switch",
        label: "Git: Switch branch",
        run: async () => {
          await openGitToolkit("branches");
        },
      },
      {
        id: "git-fetch",
        label: "Git: Fetch",
        run: async () => {
          await runScopedGit("fetch");
        },
      },
      {
        id: "git-pull",
        label: "Git: Pull",
        run: async () => {
          await runScopedGit("pull");
        },
      },
      {
        id: "git-push",
        label: "Git: Push",
        run: async () => {
          await runScopedGit("push");
        },
      },
      {
        id: "git-stash",
        label: "Git: Stash",
        run: async () => {
          await runScopedGit("stash");
        },
      },
      {
        id: "git-stash-pop",
        label: "Git: Pop stash",
        run: async () => {
          await runScopedGit("stash-pop");
        },
      },
      {
        id: "git-stashes",
        label: "Git: Stashes",
        run: async () => {
          await openGitToolkit("stashes");
        },
      },
      {
        id: "git-worktrees",
        label: "Git: Worktrees",
        run: async () => {
          await openGitToolkit("worktrees");
        },
      },
      {
        id: "git-pull-requests",
        label: "Git: Pull requests",
        run: async () => {
          const target = resolveGitTarget("main");
          if (!target) {
            toast.error("No git project");
            return;
          }
          await openGitToolkitAt({ ...target, openPullRequests: true });
        },
      },
      {
        id: "files-panel",
        label: "Files",
        run: async () => {
          const { openFilesPanel } = await import("@/features/files");
          const target = resolveGitTarget();
          const scope = currentScope();
          const projectId = target?.projectId || (scope !== DEFAULT_SCOPE ? scope : "");
          if (!projectId) {
            toast.error("Open a project first");
            return;
          }
          openFilesPanel(projectId);
        },
      },
      {
        id: "browser-panel",
        label: "Browser",
        run: async () => {
          const { openBrowserPanel } = await import("@/features/browser");
          const target = resolveGitTarget();
          const scope = currentScope();
          const projectId = target?.projectId || (scope !== DEFAULT_SCOPE ? scope : "");
          if (!projectId) {
            toast.error("Open a project first");
            return;
          }
          openBrowserPanel(projectId);
        },
      },
      {
        id: "add-project",
        label: "Add project",
        run: async () => {
          const { addProjectFolder } = await import("@/lib/menuActions");
          await addProjectFolder();
        },
      },
      {
        id: "new-team",
        label: "New team",
        run: async () => {
          const { openNewTeam } = await import("@/features/teams");
          const target = resolveGitTarget();
          const scope = currentScope();
          const projectId = target?.projectId || (scope !== DEFAULT_SCOPE ? scope : "");
          openNewTeam(projectId);
        },
      },
      {
        id: "new-bot",
        label: "New bot",
        run: async () => {
          const { openNewBot } = await import("@/features/bots/BotsSection");
          openNewBot();
        },
      },
      {
        id: "new-automation",
        label: "New automation",
        run: async () => {
          const { openNewAutomation } = await import("@/features/automations");
          const target = resolveGitTarget();
          const scope = currentScope();
          const projectId = target?.projectId || (scope !== DEFAULT_SCOPE ? scope : "");
          openNewAutomation(projectId || undefined);
        },
      },
      {
        id: "manage-automations",
        label: "Automations",
        run: async () => {
          const { openAutomationsManager } = await import("@/features/automations");
          const target = resolveGitTarget();
          const scope = currentScope();
          const projectId = target?.projectId || (scope !== DEFAULT_SCOPE ? scope : "");
          openAutomationsManager(projectId || undefined);
        },
      },
      {
        id: "settings-memory",
        label: "Settings: Memory",
        run: async () => {
          openSettings("memory");
        },
      },
      {
        id: "settings-instructions",
        label: "Settings: Instructions",
        run: async () => openSettings("instructions"),
      },
      {
        id: "settings-permissions",
        label: "Settings: Permissions",
        run: async () => openSettings("permissions"),
      },
      {
        id: "settings-account",
        label: "Settings: Account",
        run: async () => openSettings("account"),
      },
      {
        id: "review-changes",
        label: "Review changes",
        run: async () => {
          const { openChangesReview } = await import("@/features/files");
          const target = resolveGitTarget();
          const scope = currentScope();
          const projectId = target?.projectId || (scope !== DEFAULT_SCOPE ? scope : "");
          if (!projectId) {
            toast.error("Open a project first");
            return;
          }
          openChangesReview(projectId);
        },
      },
      {
        id: "keep-awake",
        label: "Toggle keep awake",
        run: async () => {
          const { KeepAwakeActive, SetKeepAwake } = await import("../../../wailsjs/go/main/App");
          const on = !(await KeepAwakeActive());
          await SetKeepAwake(on);
          toast.message(on ? "Keeping this machine awake" : "Sleep allowed again");
        },
      },
      {
        id: "zen-mode",
        label: "Toggle zen mode",
        run: async () => {
          const { toggleZenMode } = await import("@/store/ui");
          toggleZenMode();
        },
      },
      {
        id: "usage",
        label: "Usage",
        run: async () => {
          uiStore.set({ usageModalOpen: true });
        },
      },
      {
        id: "quick-entry",
        label: "Quick Entry",
        run: async () => {
          const { ShowQuickEntry } = await import("../../../wailsjs/go/main/App");
          await ShowQuickEntry();
        },
      },
      {
        id: "bot-bubbles",
        label: "Toggle bot bubbles",
        run: async () => {
          const { ToggleBotBubbles } = await import("@/features/bot-overlay");
          await ToggleBotBubbles();
        },
      },
      {
        id: "script-runner",
        label: "Script runner",
        run: async () => {
          const { RunAppExtensionCommand } = await import("../../../wailsjs/go/main/App");
          await RunAppExtensionCommand("script-runner", "open", "");
          window.dispatchEvent(
            new CustomEvent("qterm:open-extension-chip", { detail: "script-runner:scripts" })
          );
        },
      },
      {
        id: "toggle-tools-panel",
        label: "Toggle right tools panel",
        run: async () => {
          toggleToolsSidebar();
        },
      },
      {
        id: "toggle-session-view",
        label: "Switch between chat and terminal view",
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
        id: "toggle-dictation",
        label: "Toggle voice dictation",
        run: async () => {
          const { toggleDictation } = await import("@/features/dictation");
          await toggleDictation();
        },
      },
      {
        id: "find-in-terminal",
        label: "Find in terminal",
        run: async () => {
          if (!uiStore.get().focusedSessionId) {
            toast.message("Focus a session first");
            return;
          }
          uiStore.set({ terminalFindOpen: true });
        },
      },
      {
        id: "new-session",
        label: "New session",
        run: async () => {
          await createDefaultAgentChat();
        },
      },
      {
        id: "new-session-scope",
        label: "New session in current project",
        run: async () => {
          const scope = currentScope();
          if (scope === DEFAULT_SCOPE) await createDefaultAgentChat();
          else await createAgentChat(scope);
        },
      },
      {
        id: "new-term",
        label: "New terminal",
        run: async () => {
          await createDefaultTerminal();
        },
      },
      {
        id: "new-term-scope",
        label: "New terminal in current project",
        run: async () => {
          const scope = currentScope();
          if (scope === DEFAULT_SCOPE) await createDefaultTerminal();
          else await createTerminal(scope);
        },
      },
      {
        id: "new-worktree-term",
        label: "New worktree terminal",
        run: async () => {
          const scope = currentScope();
          const project = uiStore.get().projects.find((p) => p.id === scope);
          if (!project) {
            toast.error("Open a project first");
            return;
          }
          const st = asStatus(await GetGitStatus(project.path));
          if (!st?.isRepo) {
            toast.error("Not a git repository");
            return;
          }
          setWorktreePick({ id: project.id, path: project.path });
        },
      },
      {
        id: "split-right",
        label: "Split right",
        run: async () => splitFocused("horizontal"),
      },
      {
        id: "split-down",
        label: "Split down",
        run: async () => splitFocused("vertical"),
      },
      {
        id: "copy-last-output",
        label: "Copy last command output",
        run: async () => {
          const id = uiStore.get().focusedSessionId;
          if (!id) {
            toast.error("No focused terminal");
            return;
          }
          try {
            await CopyLastCommandOutput(id);
            toast.message("Copied last command output");
          } catch (e) {
            toast.error(String((e as { message?: string })?.message || e || "No command output yet"));
          }
        },
      },
      {
        id: "prev-command",
        label: "Previous command",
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
        label: "Next command",
        run: async () => {
          const id = uiStore.get().focusedSessionId;
          if (id) {
            const { jumpSessionCommand } = await import("@/features/terminal/sessionTerminals");
            jumpSessionCommand(id, 1);
          }
        },
      },
      {
        id: "next-terminal",
        label: "Next terminal",
        run: async () => {
          const { cycleTerminal } = await import("@/app/splitActions");
          await cycleTerminal(1);
        },
      },
      {
        id: "prev-terminal",
        label: "Previous terminal",
        run: async () => {
          const { cycleTerminal } = await import("@/app/splitActions");
          await cycleTerminal(-1);
        },
      },
      {
        id: "toggle-sidebar",
        label: "Toggle sidebar",
        run: async () => {
          uiStore.set({ sidebarOpen: !uiStore.get().sidebarOpen });
          await persistUIPrefs();
        },
      },
      {
        id: "settings",
        label: "Settings",
        run: async () => openSettings("appearance"),
      },
      {
        id: "check-updates",
        label: "Check for Updates",
        run: async () => {
          await runManualUpdateCheck();
        },
      },
      {
        id: "settings-updates",
        label: "Settings: Updates",
        run: async () => openSettings("updates"),
      },
      {
        id: "reload-window",
        label: "Reload Window",
        run: async () => {
          const { WindowReloadApp } = await import("../../../wailsjs/runtime/runtime");
          WindowReloadApp();
        },
      },
      {
        id: "theme-dark",
        label: "Theme: Dark",
        run: async () => {
          uiStore.set({ theme: "dark" });
          applyTheme("dark");
          await SaveTheme("dark");
        },
      },
      {
        id: "theme-modern-dark",
        label: "Theme: Modern Dark",
        run: async () => {
          uiStore.set({ theme: "modern-dark" });
          applyTheme("modern-dark");
          await SaveTheme("modern-dark");
        },
      },
      {
        id: "theme-light",
        label: "Theme: Light",
        run: async () => {
          uiStore.set({ theme: "light" });
          applyTheme("light");
          await SaveTheme("light");
        },
      },
      {
        id: "theme-system",
        label: "Theme: System",
        run: async () => {
          uiStore.set({ theme: "system" });
          applyTheme("system");
          await SaveTheme("system");
        },
      },
      {
        id: "close-pane",
        label: "Close focused pane",
        run: async () => {
          const { focusedPaneId, splitTree } = uiStore.get();
          if (!focusedPaneId || !splitTree) return;
          await closePane(focusedPaneId);
        },
      },
      {
        id: "delete-session",
        label: "Delete focused terminal",
        run: async () => {
          const { focusedSessionId } = uiStore.get();
          if (!focusedSessionId) return;
          await requestDeleteSession(focusedSessionId);
        },
      },
      ...snippetsFor(snippets, open ? focusedProjectId() : null).map((snippet) => ({
        id: `snippet-${snippet.id}`,
        label: snippet.keyword ? `Snippet: ${snippet.name} (${snippet.keyword})` : `Snippet: ${snippet.name}`,
        run: async () => {
          await insertSnippet(snippet);
        },
      })),
    ],
    [snippets, open]
  );

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => uiStore.set({ paletteOpen: v, quickOpen: v ? false : uiStore.get().quickOpen })}>
        <DialogContent
          position="top"
          size="lg"
          showClose={false}
          className="flex flex-col overflow-hidden rounded-lg p-0 shadow-xl"
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <Command className="flex min-h-0 max-h-full flex-col overflow-hidden bg-popover" label="Command palette">
            <Command.Input
              value={q}
              onValueChange={setQ}
              placeholder="Type a command…"
              className="h-11 w-full shrink-0 bg-transparent px-4 text-[13px] outline-none placeholder:text-muted-foreground"
            />
            <div className="mx-3 h-px shrink-0 bg-secondary" />
            <Command.List className="min-h-0 flex-1 overflow-auto p-2">
              <Command.Empty className="px-2 py-4 text-[13px] text-muted-foreground">No results.</Command.Empty>
              {actions.map((a) => (
                <Command.Item
                  key={a.id}
                  value={a.label}
                  onSelect={() => {
                    uiStore.set({ paletteOpen: false });
                    void Promise.resolve(a.run()).catch((err) => {
                      toast.error(
                        String((err as { message?: string })?.message || err || "Command failed")
                      );
                    });
                  }}
                  className="cursor-pointer rounded-md px-2.5 py-2 text-[13px] aria-selected:bg-accent"
                >
                  {a.label}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </DialogContent>
      </Dialog>
      {worktreePick ? (
        <GitWorktreePicker
          open
          onOpenChange={(next) => {
            if (!next) setWorktreePick(null);
          }}
          projectId={worktreePick.id}
          path={worktreePick.path}
        />
      ) : null}
    </>
  );
}
