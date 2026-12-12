import type { KeyChord, ShortcutId, ShortcutMeta } from "./types";

export const SHORTCUT_META: ShortcutMeta[] = [
  {
    id: "commandPalette",
    label: "Command palette",
    group: "General",
    whenSettings: "allow",
  },
  {
    id: "quickOpen",
    label: "Quick open",
    description: "Jump to a file, symbol or terminal",
    group: "General",
    whenSettings: "block",
  },
  {
    id: "projectPicker",
    label: "Switch project",
    description: "Jump to a project, or prefix # for sessions",
    group: "Project",
    whenSettings: "block",
  },
  {
    id: "sessionPicker",
    label: "Switch session",
    description: "Search sessions across all projects",
    group: "General",
    whenSettings: "block",
  },
  {
    id: "openShortcuts",
    label: "Keyboard shortcuts",
    description: "View and customize keyboard shortcuts",
    group: "General",
    whenSettings: "allow",
  },
  {
    id: "toggleTerminal",
    label: "Toggle terminal",
    description: "Focus or open a shell terminal in the active project",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "agentSessions",
    label: "Agent sessions",
    description: "Resume an agent session from disk",
    group: "General",
    whenSettings: "block",
  },
  {
    id: "findInTerminal",
    label: "Find in terminal",
    description: "Search within the focused terminal",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "openSettings",
    label: "Open settings",
    group: "General",
    whenSettings: "allow",
  },
  {
    id: "toggleTheme",
    label: "Toggle light / dark",
    group: "General",
    whenSettings: "allow",
  },
  {
    id: "zoomIn",
    label: "Zoom in",
    group: "View",
    whenSettings: "allow",
  },
  {
    id: "zoomOut",
    label: "Zoom out",
    group: "View",
    whenSettings: "allow",
  },
  {
    id: "zoomReset",
    label: "Reset zoom",
    group: "View",
    whenSettings: "allow",
  },
  {
    id: "toggleSidebar",
    label: "Toggle sidebar",
    group: "View",
    whenSettings: "block",
  },
  {
    id: "toggleToolsSidebar",
    label: "Toggle tools",
    group: "View",
    whenSettings: "block",
  },
  {
    id: "newTerminal",
    label: "New session",
    description: "Open an agent chat",
    group: "Agents",
    whenSettings: "block",
  },
  {
    id: "cyclePaneNext",
    label: "Next pane",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "cyclePanePrev",
    label: "Previous pane",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "cycleTerminalNext",
    label: "Next terminal",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "cycleTerminalPrev",
    label: "Previous terminal",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "splitRight",
    label: "Split right",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "splitDown",
    label: "Split down",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "closePane",
    label: "Close pane",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "renameTerminal",
    label: "Rename terminal",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "deleteTerminal",
    label: "Delete terminal",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "newTerminalInProject",
    label: "New session in project",
    description: "Open an agent chat in the active project",
    group: "Project",
    whenSettings: "block",
  },
  {
    id: "renameProject",
    label: "Rename project",
    group: "Project",
    whenSettings: "block",
  },
  {
    id: "revealProject",
    label: "Reveal folder",
    group: "Project",
    whenSettings: "block",
  },
  {
    id: "removeProject",
    label: "Remove project",
    group: "Project",
    whenSettings: "block",
  },
  {
    id: "gitToolkit",
    label: "Git",
    description: "Pull, push, stage, commit, and switch branches",
    group: "Project",
    whenSettings: "block",
  },
  {
    id: "copyLastOutput",
    label: "Copy last command output",
    description: "Copy the output of the last shell command",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "prevCommand",
    label: "Previous command",
    description: "Scroll to the previous prompt mark",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "nextCommand",
    label: "Next command",
    description: "Scroll to the next prompt mark",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "jumpUnread",
    label: "Jump to unread",
    description: "Focus the most recent terminal that needs attention",
    group: "Agents",
    whenSettings: "block",
  },
  {
    id: "snippetPalette",
    label: "Insert snippet",
    description: "Search saved commands and type them into the focused terminal",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "filesPanel",
    label: "Files",
    description: "Open the files panel for the active project",
    group: "Project",
    whenSettings: "block",
  },
  {
    id: "sessionInspector",
    label: "Session details",
    description: "Open environment, changes, and connectors for the focused session",
    group: "Agents",
    whenSettings: "block",
  },
  {
    id: "changesReview",
    label: "Review changes",
    description: "Open the changes review overlay",
    group: "Project",
    whenSettings: "block",
  },
  {
    id: "pullRequests",
    label: "Pull requests",
    description: "Open the pull request panel for the active project",
    group: "Project",
    whenSettings: "block",
  },
  {
    id: "toggleChat",
    label: "Toggle chat view",
    description: "Switch the focused session between terminal and chat",
    group: "Agents",
    whenSettings: "block",
  },
  {
    id: "keepAwake",
    label: "Keep awake",
    description: "Stop the machine from sleeping while Qterm is open",
    group: "General",
    whenSettings: "allow",
  },
  {
    id: "scriptRunner",
    label: "Script runner",
    description: "Run a saved shell snippet in the focused terminal",
    group: "Terminal",
    whenSettings: "block",
  },
  {
    id: "browserPanel",
    label: "Browser",
    description: "Open or hide the browser surface for the active project",
    group: "Project",
    whenSettings: "block",
  },
  {
    id: "newAutomation",
    label: "New automation",
    description: "Create a scheduled prompt for the active project",
    group: "Agents",
    whenSettings: "block",
  },
  {
    id: "navigateBack",
    label: "Go back",
    description: "Previous session, view, or panel",
    group: "View",
    whenSettings: "allow",
  },
  {
    id: "navigateForward",
    label: "Go forward",
    description: "Next session, view, or panel",
    group: "View",
    whenSettings: "allow",
  },
  {
    id: "toggleZenMode",
    label: "Toggle zen mode",    description: "Hide sidebar and chrome for a focus layout",
    group: "View",
    whenSettings: "allow",
  },
  {
    id: "openUsage",
    label: "Usage",
    description: "Show token usage and live limits per agent",
    group: "Agents",
    whenSettings: "allow",
  },
  {
    id: "toggleBotBubbles",
    label: "Toggle bot bubbles",
    description: "Show or hide floating bot faces on the desktop",
    group: "Agents",
    whenSettings: "allow",
  },
  {
    id: "toggleDictation",
    label: "Dictation",
    description: "Speak instead of type into the focused field or terminal",
    group: "General",
    whenSettings: "block",
  },
  {
    id: "toggleSideChat",
    label: "Toggle side chat",
    description: "Open or close the lookup side chat for the focused session",
    group: "Agents",
    whenSettings: "block",
  },
  {
    id: "undockPanel",
    label: "Open panel in window",
    description: "Undock the current review, diff, browser, or focused session",
    group: "View",
    whenSettings: "block",
  },
];

/** System-wide show/hide. Control+` (grave). Not in the in-app binding catalog. */
export const DEFAULT_GLOBAL_HOTKEY: KeyChord = {
  key: "`",
  codes: ["Backquote"],
  ctrlOnly: true,
};

/** System-wide Quick Entry. Option+Space. Not in the in-app binding catalog. */
export const DEFAULT_QUICK_ENTRY_HOTKEY: KeyChord = {
  key: " ",
  codes: ["Space"],
  alt: true,
};

/** System-wide show/hide bots. Option+Shift+B, registered in Go. Not rebindable. */
export const BOTS_GLOBAL_HOTKEY: KeyChord = {
  key: "b",
  codes: ["KeyB"],
  alt: true,
  shift: true,
};

const mod = (key: string, extra?: Partial<KeyChord>): KeyChord => ({
  key,
  metaOrCtrl: true,
  ...extra,
});

const modShift = (key: string, extra?: Partial<KeyChord>): KeyChord =>
  mod(key, { shift: true, ...extra });

// Option changes e.key on macOS (Option+B types "∫"), so Alt letter chords
// also list the physical key code.
export const DEFAULT_BINDINGS: Record<ShortcutId, KeyChord[]> = {
  commandPalette: [mod("k"), modShift("p")],
  quickOpen: [mod("p")],
  projectPicker: [mod("o")],
  sessionPicker: [modShift("o", { alt: true, codes: ["KeyO"] })],
  openShortcuts: [mod("/", { codes: ["Slash"] })],
  toggleTerminal: [mod("j")],
  agentSessions: [modShift("a")],
  findInTerminal: [mod("f")],
  openSettings: [mod(",", { codes: ["Comma"] })],
  toggleTheme: [modShift("d")],
  zoomIn: [
    mod("=", { codes: ["Equal", "NumpadAdd"] }),
    modShift("=", { codes: ["Equal"] }),
  ],
  zoomOut: [mod("-", { codes: ["Minus", "NumpadSubtract"] })],
  zoomReset: [mod("0", { codes: ["Digit0", "Numpad0"] })],
  toggleSidebar: [mod("b")],
  toggleToolsSidebar: [mod("b", { alt: true, codes: ["KeyB"] })],
  newTerminal: [mod("t")],
  cyclePaneNext: [mod("]", { codes: ["BracketRight"] })],
  cyclePanePrev: [mod("[", { codes: ["BracketLeft"] })],
  cycleTerminalNext: [
    modShift("]", { codes: ["BracketRight"] }),
    { key: "Tab", codes: ["Tab"], ctrlOnly: true },
  ],
  cycleTerminalPrev: [
    modShift("[", { codes: ["BracketLeft"] }),
    { key: "Tab", codes: ["Tab"], ctrlOnly: true, shift: true },
  ],
  splitRight: [modShift("l")],
  splitDown: [modShift("j")],
  closePane: [modShift("w")],
  renameTerminal: [modShift("r")],
  deleteTerminal: [modShift("Backspace", { codes: ["Backspace"] })],
  newTerminalInProject: [modShift("t")],
  renameProject: [modShift("e")],
  revealProject: [modShift("o")],
  removeProject: [modShift("Backspace", { codes: ["Backspace"], alt: true })],
  gitToolkit: [modShift("g")],
  snippetPalette: [modShift("s")],
  copyLastOutput: [modShift("c")],
  prevCommand: [modShift("ArrowUp", { codes: ["ArrowUp"] })],
  nextCommand: [modShift("ArrowDown", { codes: ["ArrowDown"] })],
  jumpUnread: [modShift("u")],
  filesPanel: [modShift("f")],
  sessionInspector: [modShift("i")],
  changesReview: [modShift("y")],
  pullRequests: [mod("p", { alt: true, codes: ["KeyP"] })],
  toggleChat: [modShift("h")],
  keepAwake: [modShift("k")],
  scriptRunner: [modShift(";")],
  browserPanel: [modShift("b")],
  newAutomation: [modShift("m")],
  toggleZenMode: [mod("z", { alt: true, codes: ["KeyZ"] })],
  openUsage: [mod("u", { alt: true, codes: ["KeyU"] })],
  toggleBotBubbles: [mod("o", { alt: true, codes: ["KeyO"] })],
  toggleDictation: [mod("d", { alt: true, codes: ["KeyD"] })],
  toggleSideChat: [mod("s", { alt: true, codes: ["KeyS"] })],
  undockPanel: [mod("n", { alt: true, codes: ["KeyN"] })],
  navigateBack: [{ key: "ArrowLeft", codes: ["ArrowLeft"], alt: true }],
  navigateForward: [{ key: "ArrowRight", codes: ["ArrowRight"], alt: true }],
};

export const SHORTCUT_GROUPS: Array<ShortcutMeta["group"]> = ["General", "View", "Terminal", "Project", "Agents"];

export function metaFor(id: ShortcutId): ShortcutMeta {
  const m = SHORTCUT_META.find((s) => s.id === id);
  if (!m) throw new Error(`Unknown shortcut: ${id}`);
  return m;
}
