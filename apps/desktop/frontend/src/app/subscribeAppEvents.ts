import { Call } from "@/engine/runtime";
import { toast } from "sonner";
import { noteApprovalReveal } from "@/features/approvals";
import { NAV } from "@/features/settings/nav";
import { followDoodleMenu, toggleDoodle } from "@/features/doodle";
import { routeAppFind } from "@/features/sidebar/appFind";
import { releaseDraft } from "@/features/chat/composer/composerDrafts";
import { isKeybindingCapturing } from "@/lib/shortcuts/capture";
import { openOrchestratorView } from "@/features/orchestrators/openOrchestratorView";
import { refreshExtensions } from "@/features/extensions";
import { refreshArchivedSessions } from "@/lib/sessionArchive";
import { focusSession, panelUpdatesForScope, scopeKey } from "@/lib/sessions";
import { openPullRequest } from "@/features/pull-request/openPullRequest";
import { openTabFromWindow } from "@/features/panels/moveTab";
import { disposeSession } from "@/features/terminal/terminalEntries";
import { detachBrowserTab, forgetProject } from "@/lib/panes";
import { pruneTabStates } from "@/lib/panelTabs";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { scheduleHasTab, tabProjectId, orchestratorHasTab } from "@/lib/workspaceTabs";
import { agentsFromLiveSessions, mapLiveSessions, sortSessionsByStart } from "@/lib/sessionTitles";
import {
  adjustUiZoom,
  collectSessionIds,
  openAbout,
  openSettings,
  setUiZoom,
  splitPane,
  toggleZenMode,
  UI_ZOOM_DEFAULT,
  uiStore,
  findLeafBySession,
  listLeaves,
  leaf,
} from "@/store/ui";
import { inBotSpace } from "@/lib/botSpace";
import { sessionCheckout, tabCheckout } from "@/lib/checkout";
import { FsReveal, ListSchedules, ListProjects, ListSessions, OpenPanelWindows, SaveActiveScope, SaveLayout } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";

type Off = (() => void) | undefined;

function on(event: string, handler: (...args: any[]) => void): Off {
  return (EventsOn as any)(event, handler) as Off;
}

/** Wails / menu events that keep the UI in sync after bootstrap. */
export function subscribeAppEvents(): () => void {
  // Focusing a tab, however it happens (click, keys, back/forward, a close),
  // moves the active scope to its project. Orchestrator and schedule tabs too.
  const offFocusScope = uiStore.subscribe((s, prev) => {
    if (!s.uiReady || !s.focusedSessionId || s.focusedSessionId === prev.focusedSessionId) return;
    const session = s.sessions.find((x) => x.id === s.focusedSessionId);
    if (session && (isPanelTerminal(session) || inBotSpace(session))) return;
    const projectId = tabProjectId(s.focusedSessionId, s.sessions, s.workspaceTabProjects);
    if (projectId === undefined) return;
    // The New tab opens on, and the panels stay on, the worktree just worked in.
    const checkout = session ? sessionCheckout(session) : tabCheckout(s.focusedSessionId, s);
    const activeCheckout = checkout && checkout !== projectId ? checkout : null;
    if (s.activeCheckout !== activeCheckout) uiStore.set({ activeCheckout });
    const nextScope = scopeKey(projectId);
    if (s.activeScope === nextScope) return;
    uiStore.set({
      activeScope: nextScope,
      ...panelUpdatesForScope(s, nextScope),
    });
    void SaveActiveScope(nextScope);
    // A restart loads the active scope's layout: keep it the tree on screen,
    // or a tab focused without a layout change would be missing from it.
    if (s.splitTree) void SaveLayout(nextScope, s.splitTree as never);
  });

  // What was known of a closed tab goes with it, however it closed.
  const offTabStates = uiStore.subscribe((s, prev) => {
    if (s.splitTree === prev.splitTree) return;
    const tabStates = pruneTabStates(s.tabStates, new Set(collectSessionIds(s.splitTree)));
    if (tabStates !== s.tabStates) uiStore.set({ tabStates });
  });
  void OpenPanelWindows()
    .then((keys) => {
      if (keys?.length) uiStore.set({ undockedPanels: Object.fromEntries(keys.map((key) => [key, true])) });
    })
    .catch(() => undefined);

  const offs: Off[] = [
    offFocusScope,
    offTabStates,
    followDoodleMenu(),
    on("session:renamed", (payload?: { id?: string; name?: string }) => {
      const id = payload?.id;
      const name = String(payload?.name || "").trim();
      if (!id || !name) return;
      uiStore.set({
        sessions: uiStore.get().sessions.map((s) => (s.id === id ? { ...s, name } : s)),
      });
    }),

    on("projects:changed", async () => {
      const projects = await ListProjects();
      uiStore.set({ projects: (projects || []).slice() });
    }),

    on("projects:removed", (id?: string) => {
      if (id) void forgetProject(id);
    }),

    on("sessions:changed", async () => {
      const sessions = await ListSessions();
      const raw = sessions || [];
      const live = mapLiveSessions(raw, uiStore.get().sessions);
      const alive = new Set(live.map((s) => s.id));
      for (const s of uiStore.get().sessions) {
        if (!alive.has(s.id)) {
          releaseDraft(s.id);
          disposeSession(s.id);
        }
      }
      const agents = agentsFromLiveSessions(raw);
      for (const [id, v] of Object.entries(uiStore.get().sessionAgents)) {
        // Keep hook-detected CLI only when backend session metadata doesn't already name one.
        if (alive.has(id) && !agents[id]) agents[id] = v;
      }
      uiStore.set({
        sessions: sortSessionsByStart(live),
        sessionAgents: agents,
      });
    }),

    on("sessions:archived-changed", () => {
      void refreshArchivedSessions();
    }),

    on("deeplink:session", (payload?: { sessionId?: string }) => {
      const id = String(payload?.sessionId || "").trim();
      if (!id) return;
      if (uiStore.get().sessions.some((s) => s.id === id)) {
        void focusSession(id);
        return;
      }
      // A session a link just started lands with the next sessions refresh.
      const stop = uiStore.subscribe((s) => {
        if (!s.sessions.some((x) => x.id === id)) return;
        stop();
        window.clearTimeout(timer);
        void focusSession(id);
      });
      const timer = window.setTimeout(stop, 5_000);
    }),

    // Opened by an agent for a session of its own: listed, without going there.
    on("projects:added", (project?: { id?: string }) => {
      const { projects } = uiStore.get();
      if (!project?.id || projects.some((p) => p.id === project.id)) return;
      uiStore.set({ projects: [...projects, project as (typeof projects)[number]] });
    }),

    on("deeplink:failed", (message?: string) => {
      toast.error(String(message || "Could not start the session"));
    }),

    on("deeplink:project-opened", (project?: { id?: string; name?: string; path?: string }) => {
      const id = String(project?.id || "").trim();
      if (!id) return;
      const state = uiStore.get();
      if (!state.projects.some((p) => p.id === id)) {
        uiStore.set({ projects: [...state.projects, project as (typeof state.projects)[number]] });
      }
      void import("@/lib/sessions").then(({ setActiveScope }) => setActiveScope(id));
    }),

    on("deeplink:extension", (payload?: { id?: string }) => {
      const id = String(payload?.id || "").trim();
      if (!id) return;
      void import("@/features/extensions").then(({ setLinkedExtension }) => setLinkedExtension(id));
      openSettings("extensions");
    }),

    on("deeplink:orchestrator", (payload?: { id?: string }) => {
      const id = String(payload?.id || "").trim();
      if (!id) return;
      void Promise.all([import("@/features/orchestrators/useOrchestrators"), import("@/features/orchestrators/openOrchestratorView")]).then(
        async ([{ refreshOrchestrators, orchestratorsSnapshot }, { openOrchestratorView }]) => {
          await refreshOrchestrators();
          const orchestrator = orchestratorsSnapshot().orchestrators.find((t) => t.id === id);
          if (orchestrator && orchestratorHasTab(orchestrator)) openOrchestratorView(orchestrator.id, orchestrator.projectId || "");
        }
      );
    }),

    on("deeplink:schedule", (payload?: { id?: string }) => {
      const id = String(payload?.id || "").trim();
      if (!id) return;
      void Promise.all([ListSchedules(), import("@/features/schedules/openScheduleDetail")]).then(
        ([list, { openScheduleDetail }]) => {
          const schedule = (list || []).find((a) => a.id === id);
          if (schedule && scheduleHasTab(schedule)) openScheduleDetail(schedule);
        }
      );
    }),

    on("deeplink:project", (payload?: { projectId?: string }) => {
      const id = String(payload?.projectId || "").trim();
      if (!id) return;
      void import("@/lib/sessions").then(({ setActiveScope }) => setActiveScope(id));
    }),

    on("workspace:open-tab", (payload?: { tab?: string; line?: number; column?: number }) => {
      if (payload?.tab) void openTabFromWindow(payload.tab, payload.line || 0, payload.column || 0);
    }),

    // An extension asked for it; the app checked that it exists.
    on("pr:open", (payload?: { projectId?: string; number?: number }) => {
      if (payload?.projectId && payload.number) openPullRequest(payload.projectId, payload.number);
    }),

    on("panel:closed", (payload?: { kind?: string }) => {
      const kind = String(payload?.kind || "");
      if (!kind) return;
      const next = { ...uiStore.get().undockedPanels };
      delete next[kind];
      uiStore.set({ undockedPanels: next });
    }),

    on("bot-overlay:enabled", (on?: boolean) => {
      uiStore.set({ botBubbles: on !== false });
    }),

    on("app:open-settings", (page?: string) => {
      openSettings(NAV.find((n) => n.id === page)?.id);
    }),

    on("browser:open-panel", (payload?: { projectId?: string; tabId?: string }) => {
      const projectId = String(payload?.projectId || "").trim();
      if (!projectId) return;
      const tabId = String(payload?.tabId || "").trim() || undefined;
      void import("@/features/browser").then(({ openBrowserPanel }) => openBrowserPanel(projectId, tabId));
    }),

    on(
      "browser:agent-opened",
      (page?: { projectId?: string; tabId?: string; sessionId?: string; split?: boolean }) => {
        const projectId = String(page?.projectId || "").trim();
        const tabId = String(page?.tabId || "").trim();
        if (!projectId || !tabId) return;
        void import("@/features/browser").then(({ showAgentPage }) =>
          showAgentPage({ projectId, tabId, sessionId: page?.sessionId, split: page?.split })
        );
      }
    ),

    on("browser:tab-closed", (tabId?: string) => {
      const closedId = String(tabId || "").trim();
      if (closedId) void detachBrowserTab(closedId);
    }),

    on("browser:download", (payload?: { filename?: string; path?: string; error?: string }) => {
      const name = String(payload?.filename || "").trim() || "file";
      const err = String(payload?.error || "").trim();
      const path = String(payload?.path || "").trim();
      if (err) {
        toast.error(`Couldn't download ${name}`);
        return;
      }
      toast.success(
        `Downloaded ${name}`,
        path
          ? {
              action: {
                label: "Show in Finder",
                onClick: () => {
                  void FsReveal("", path)
                    .then((res) => {
                      if (res && !res.ok) toast.error(res.error || "Could not show file in Finder");
                    })
                    .catch(() => toast.error("Could not show file in Finder"));
                },
              },
            }
          : undefined
      );
    }),

    on("appext:changed", () => {
      void refreshExtensions();
    }),

    on("app:open-about", () => {
      openAbout();
    }),

    on("app:open-inspector", () => {
      void Call.ByName("main.App.ToggleDevTools").catch(() => {});
    }),

    on("app:focus-session", (sessionId?: string) => {
      if (!sessionId) return;
      noteApprovalReveal(sessionId);
      void focusSession(sessionId);
    }),

    on("app:open-orchestrator", (target?: { id?: string; projectId?: string }) => {
      if (target?.id) openOrchestratorView(target.id, target.projectId || "");
    }),

    on("app:toggle-zen", () => {
      toggleZenMode();
    }),

    on("app:toggle-doodle", () => {
      toggleDoodle();
    }),

    on("app:zoom", (direction?: string) => {
      if (direction === "in") void adjustUiZoom(1);
      else if (direction === "out") void adjustUiZoom(-1);
      else if (direction === "reset") void setUiZoom(UI_ZOOM_DEFAULT);
    }),

    on("app:find", (target?: string) => {
      if (target && target !== "main") return;
      if (isKeybindingCapturing()) return;
      routeAppFind();
    }),

    on("app:open-usage", () => {
      uiStore.set({ usageModalOpen: true });
    }),

    on("app:menu-command", (command?: string) => {
      switch (command) {
        case "command-palette":
          uiStore.set({
            paletteOpen: true,
            quickOpen: false,
            agentSessionsOpen: false,
            snippetsOpen: false,
            sessionSearchOpen: false,
            terminalFindOpen: false,
          });
          break;
        case "add-project":
          void import("@/lib/menuActions").then((m) => m.addProjectFolder());
          break;
        case "session-history":
          uiStore.set({
            agentSessionsOpen: true,
            paletteOpen: false,
            quickOpen: false,
            snippetsOpen: false,
            sessionSearchOpen: false,
            terminalFindOpen: false,
          });
          break;
        case "new-schedule":
          void import("@/lib/workspaceEvents").then((m) => m.dispatchNewSchedule(""));
          break;
        case "new-bot":
          void import("@/lib/workspaceEvents").then((m) => m.dispatchNewBot());
          break;
        default:
          break;
      }
    }),

    on("app:jump-unread", () => {
      void import("@/lib/jumpToNextNeed").then((m) => m.jumpToNextNeed());
    }),

    on("app:split-session", (payload?: {
      besideId?: string;
      newId?: string;
      name?: string;
      projectId?: string;
      cwd?: string;
      direction?: string;
    }) => {
      const besideId = payload?.besideId;
      const newId = payload?.newId;
      if (!besideId || !newId) return;
      const state = uiStore.get();
      const info = {
        id: newId,
        name: String(payload?.name || "Terminal"),
        projectId: String(payload?.projectId || ""),
        cwd: String(payload?.cwd || ""),
      };
      const sessions = [...state.sessions.filter((s) => s.id !== newId), info];
      let tree = state.splitTree;
      const direction = payload?.direction === "down" ? "vertical" : "horizontal";
      const beside = tree ? findLeafBySession(tree, besideId) : null;
      if (tree && beside) {
        tree = splitPane(tree, beside.id, direction, newId);
      } else if (tree) {
        const paneId = state.focusedPaneId || listLeaves(tree)[0]?.id;
        tree = paneId ? splitPane(tree, paneId, direction, newId) : leaf(newId);
      } else {
        tree = leaf(newId);
      }
      const shown = findLeafBySession(tree, newId);
      uiStore.set({
        sessions,
        splitTree: tree,
        focusedPaneId: shown?.id ?? null,
        focusedSessionId: newId,
      });
      void SaveLayout(state.activeScope, tree as never);
      void focusSession(newId);
    }),
  ];

  return () => {
    for (const off of offs) {
      if (typeof off === "function") off();
    }
  };
}
