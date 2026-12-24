import { DEFAULT_SCOPE, loadScopeLayout, isUnbound } from "@/lib/sessions";
import { agentsFromLiveSessions, mapLiveSessions, sortSessionsByStart } from "@/lib/sessionTitles";
import {
  applyConfigChrome,
  applyTheme,
  clampFontSize,
  COMPOSER_GLOW_DEFAULT,
  clampNotifyCommandMinSec,
  DEFAULT_IDE,
  isThemeMode,
  persistUIPrefs,
  sanitizeKeybindings,
  uiStore,
  type ThemeMode,
} from "@/store/ui";
import { getActiveExtensionThemeKey } from "@/features/extensions/themes";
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
    return;
  }

  const themeMode: ThemeMode = isThemeMode(cfg.theme) ? cfg.theme : "system";
  // An extension theme already on brings its own light or dark.
  if (!getActiveExtensionThemeKey()) applyTheme(themeMode);
  applyConfigChrome(cfg);

  const rawProjects = Array.isArray(cfg.projects) ? cfg.projects : [];
  // Config order is the sidebar order.
  const cfgProjects = rawProjects;
  const needsSetup = !cfg.setupComplete;
  uiStore.set({
    uiReady: true,
    appMode: needsSetup ? "setup" : "workspace",
    theme: themeMode,
    fontSize: clampFontSize(cfg.fontSize),
    shell: cfg.shell || "",
    defaultIDE: typeof cfg.defaultIDE === "string" ? cfg.defaultIDE : DEFAULT_IDE,
    activeScope: cfg.activeScope || DEFAULT_SCOPE,
    projects: cfgProjects,
    sessions: [],
    archivedSessions: [],
    handoffSourceId: null,
    keybindings: sanitizeKeybindings(cfg.keybindings),
    snippets: sanitizeSnippets(cfg.snippets),
    notifyAgent: cfg.notifyAgent !== false,
    notifyCommand: cfg.notifyCommand !== false,
    notifyCommandMinSec: clampNotifyCommandMinSec(
      typeof cfg.notifyCommandMinSec === "number" ? cfg.notifyCommandMinSec : 0,
    ),
    confirmQuitWhileWorking: cfg.confirmQuitWhileWorking !== false,
    menuBarIcon: cfg.menuBarIcon !== false,
    showLiveUsage: !cfg.hideLiveUsage,
    globalHotkey:
      cfg.globalHotkey && typeof cfg.globalHotkey === "object"
        ? {
            key: typeof cfg.globalHotkey.key === "string" ? cfg.globalHotkey.key : "",
            codes: Array.isArray(cfg.globalHotkey.codes)
              ? cfg.globalHotkey.codes.filter((c): c is string => typeof c === "string")
              : undefined,
            metaOrCtrl: !!cfg.globalHotkey.metaOrCtrl,
            ctrlOnly: !!cfg.globalHotkey.ctrlOnly,
            shift: !!cfg.globalHotkey.shift,
            alt: !!cfg.globalHotkey.alt,
          }
        : null,
    quickEntryHotkey:
      cfg.quickEntryHotkey && typeof cfg.quickEntryHotkey === "object"
        ? {
            key: typeof cfg.quickEntryHotkey.key === "string" ? cfg.quickEntryHotkey.key : "",
            codes: Array.isArray(cfg.quickEntryHotkey.codes)
              ? cfg.quickEntryHotkey.codes.filter((c): c is string => typeof c === "string")
              : undefined,
            metaOrCtrl: !!cfg.quickEntryHotkey.metaOrCtrl,
            ctrlOnly: !!cfg.quickEntryHotkey.ctrlOnly,
            shift: !!cfg.quickEntryHotkey.shift,
            alt: !!cfg.quickEntryHotkey.alt,
          }
        : null,
    quickEntryHotkeyDisabled: !!cfg.quickEntryHotkeyDisabled,
    zenMode: !!cfg.zenMode,
    composerGlow: typeof cfg.composerGlow === "boolean" ? cfg.composerGlow : COMPOSER_GLOW_DEFAULT,
  });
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

  const scope = cfg.activeScope || DEFAULT_SCOPE;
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

  // No live sessions — empty main pane; sidebar owns projects/sessions.
  uiStore.set({
    splitTree: null,
    focusedPaneId: null,
    focusedSessionId: null,
    activeScope: DEFAULT_SCOPE,
  });
}
