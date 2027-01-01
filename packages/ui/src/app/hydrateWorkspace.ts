import { DEFAULT_SCOPE, loadScopeLayout, isUnbound } from "@/lib/sessions";
import { agentsFromLiveSessions, mapLiveSessions, sortSessionsByStart } from "@/lib/sessionTitles";
import {
  applyConfigChrome,
  DEFAULT_IDE,
  isThemeMode,
  persistUIPrefs,
  settingsFrom,
  uiStore,
  type ThemeMode,
} from "@/store/ui";
import { markThemeRead } from "@/features/themes/bootTheme";
import { phoneScope } from "@/lib/phoneLayout";
import { settleSidebars, startOnList } from "@/lib/sidebars";
import { sanitizeSnippets } from "@/lib/snippets";
import { refreshArchivedSessions } from "@/lib/sessionArchive";
import { registerAgentCLIs, type AgentCLI } from "@/lib/providers";
import { GetConfig, ListAgentCLIs, ListProjectGroups, ListProjects, ListSessions } from "../../wailsjs/go/main/App";
import { whenAppReady } from "./whenAppReady";

/** Load config → seed UI → sync live PTYs → restore layout (or leave empty start screen). */
export async function hydrateWorkspace() {
  let cfg: Awaited<ReturnType<typeof GetConfig>>;
  try {
    await whenAppReady();
    cfg = await GetConfig();
  } catch {
    uiStore.set({ uiReady: true });
    markThemeRead();
    return;
  }

  const themeMode: ThemeMode = isThemeMode(cfg.theme) ? cfg.theme : "system";
  applyConfigChrome(cfg);
  // Before the first paint, so an open sidebar is there rather than sliding in.
  settleSidebars();
  startOnList();
  const scope = phoneScope() || cfg.activeScope || DEFAULT_SCOPE;

  const rawProjects = Array.isArray(cfg.projects) ? cfg.projects : [];
  // Config order is the sidebar order.
  const cfgProjects = rawProjects;
  const needsSetup = !cfg.setupComplete;
  uiStore.set({
    uiReady: true,
    appMode: needsSetup ? "setup" : "workspace",
    theme: themeMode,
    defaultIDE: typeof cfg.defaultIDE === "string" ? cfg.defaultIDE : DEFAULT_IDE,
    activeScope: scope,
    projects: cfgProjects,
    sessions: [],
    archivedSessions: [],
    handoffSourceId: null,
    snippets: sanitizeSnippets(cfg.snippets),
    ...settingsFrom(cfg),
    zenMode: !!cfg.zenMode,
  });
  markThemeRead();
  // Persist chrome after seed — never before, and never block listing.
  void persistUIPrefs();

  const [projects, sessions, groups] = await Promise.all([
    ListProjects(),
    ListSessions(),
    ListProjectGroups(),
    // Sessions are labelled with their agent's name from the first render.
    ListAgentCLIs()
      .then((list) => registerAgentCLIs(list as AgentCLI[] | null))
      .catch(() => undefined),
  ]);
  // Only live PTYs. Go restoreSessions() already recreated them before Ready().
  // Never fall back to config-only ghosts (that forced a pane open on reload).
  const live = sortSessionsByStart(
    mapLiveSessions(Array.isArray(sessions) ? sessions : [], [])
  );
  const nextProjects =
    Array.isArray(projects) && projects.length ? projects : cfgProjects;
  const cfgGroups = Array.isArray(cfg.groups) ? cfg.groups : [];
  uiStore.set({
    projects: nextProjects,
    projectGroups: Array.isArray(groups) && groups.length ? groups : cfgGroups,
    sessions: live,
    sessionAgents: agentsFromLiveSessions(Array.isArray(sessions) ? sessions : []),
  });
  void refreshArchivedSessions();

  if (live.length) {
    await loadScopeLayout(scope);
    if (!uiStore.get().splitTree) {
      const first = live[0];
      if (first) {
        const fallback = isUnbound(first.projectId) ? DEFAULT_SCOPE : first.projectId;
        if (fallback !== scope) await loadScopeLayout(fallback);
      }
    }
    return;
  }

  // No live sessions, but a file, a pull request or an orchestrator may be open.
  await loadScopeLayout(scope);
  if (uiStore.get().splitTree) return;

  // Empty main pane; sidebar owns projects/sessions.
  uiStore.set({
    splitTree: null,
    focusedPaneId: null,
    focusedSessionId: null,
    activeScope: DEFAULT_SCOPE,
  });
}
