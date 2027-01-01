export type ExtensionSource = {
  /** zip | folder | link | url | catalog | builtin | user (older installs) */
  kind: string;
  location: string;
  /** catalog: the folder's tree sha when installed */
  sha?: string;
};

export type ExtensionLogLine = {
  ts: number;
  level: string; // info | error
  text: string;
};

export type ExtensionBarItem = {
  id: string;
  title: string;
  icon?: string;
  command?: string;
  entry?: string;
  width?: number;
  height?: number;
  hidden?: boolean;
  order?: number;
};

export type ExtensionBottomBarItem = ExtensionBarItem & {
  align?: "left" | "right";
};

export type ExtensionSidebarView = {
  id: string;
  title: string;
  icon?: string;
  entry: string;
  side: "left" | "right";
  placement?: "tab" | "top" | "bottom";
  height?: number;
  hidden?: boolean;
  when?: string; // e.g. "git"
  order?: number;
};

export type ExtensionCommand = {
  id: string;
  title: string;
  icon?: string;
  keybinding?: string;
  open?: string;
};

export type ExtensionSetting = {
  key: string;
  title: string;
  description?: string;
  type: "boolean" | "string" | "number" | "select" | string;
  default?: boolean | string | number;
  options?: Array<{ value: string; label: string }>;
};

export type ExtensionPanel = {
  id: string;
  title: string;
  icon?: string;
  entry: string;
};

export type ExtensionWindow = {
  id: string;
  title: string;
  entry: string;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  resizable?: boolean;
  frame?: boolean;
  transparent?: boolean;
  alwaysOnTop?: boolean;
};

export type ExtensionDialog = {
  id: string;
  title: string;
  entry: string;
  width?: number;
  height?: number;
};

/** A font file in the extension, loaded under `family`. */
export type ExtensionFontFace = {
  family: string;
  file: string;
  weight?: string;
  style?: string;
};

/** CSS font stacks by what they set, plus font files to load. */
export type ExtensionFonts = {
  sans?: string;
  mono?: string;
  terminal?: string;
  faces?: ExtensionFontFace[];
};

/** What the editor reads of a VS Code colour theme (matches Go appext.EditorTheme). */
export type ExtensionEditorTheme = {
  colors: Record<string, string>;
  tokenColors: Array<{
    scope?: string[];
    settings: { foreground?: string; fontStyle?: string };
  }>;
};

export type ExtensionTheme = {
  id: string;
  label: string;
  base: string;
  colors: Record<string, string>;
  terminal?: Record<string, string>;
  fonts?: ExtensionFonts;
  radius?: string;
  /** A stylesheet on only while the theme is. */
  style?: string;
  /** The VS Code colour theme file `editorTheme` was read from. */
  editor?: string;
  editorTheme?: ExtensionEditorTheme;
  /** One of the extension's own iconThemes, put on with it. */
  iconTheme?: string;
};

/** File and folder icons (matches Go appext.IconTheme). */
export type ExtensionIconTheme = {
  id: string;
  label: string;
  /** A VS Code icon-theme JSON file. */
  path: string;
  /** Optionally every SVG by icon name, in one JSON file. */
  icons?: string;
};

export type ExtensionStyle = {
  file: string;
  windows?: string[];
};

export type ExtensionChatBlock = {
  language: string;
  entry: string;
  height?: number;
};

export type ExtensionChatAction = {
  id: string;
  title: string;
  icon?: string;
  command: string;
};

export type ExtensionMessageAction = ExtensionChatAction & {
  on?: "user" | "assistant" | "both";
};

export type ExtensionChatTimeline = {
  entry: string;
  title?: string;
};

export type ExtensionChat = {
  blocks?: ExtensionChatBlock[];
  composerActions?: ExtensionChatAction[];
  messageActions?: ExtensionMessageAction[];
  timeline?: ExtensionChatTimeline;
};

export type ExtensionBotFace = {
  id: string;
  label: string;
  image: string;
  color?: string;
  states?: Record<string, string>;
};

export type ExtensionBots = {
  faces?: ExtensionBotFace[];
  poses?: Record<string, Record<string, unknown>>;
  moods?: Record<string, Record<string, unknown>>;
};

export type ExtensionOrbs = {
  /** What the choice is called in Settings; the extension's name without one. */
  label?: string;
  /** Take only the images' shape, in the colour an orb would have. */
  tint?: boolean;
  states: Record<string, string>;
};

export type ExtensionTool = {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
};

export type ExtensionContributes = {
  themes?: ExtensionTheme[];
  iconThemes?: ExtensionIconTheme[];
  styles?: ExtensionStyle[];
  /** On under any theme; a theme's own win. */
  fonts?: ExtensionFonts;
  titleBar?: ExtensionBarItem[];
  bottomBar?: ExtensionBottomBarItem[];
  sidebar?: ExtensionSidebarView[];
  commands?: ExtensionCommand[];
  settings?: ExtensionSetting[];
  panels?: ExtensionPanel[];
  windows?: ExtensionWindow[];
  dialogs?: ExtensionDialog[];
  chat?: ExtensionChat;
  bots?: ExtensionBots;
  orbs?: ExtensionOrbs;
  tools?: ExtensionTool[];
  editor?: { lineNotes?: boolean };
};

/** Extension as the list UI sees it (matches Go appext.Info). */
export type ExtensionInfo = {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  error?: string;
  enabled: boolean;
  source: ExtensionSource;
  homepage?: string;
  screenshots?: string[];
  capabilities: string[];
  granted: string[];
  /** Asked for in the manifest, not granted. */
  pending: string[];
  /** none | running | stopped | needs-approval | failed */
  background: string;
  contributes: ExtensionContributes;
  logs: ExtensionLogLine[];
  autoUpdate: boolean;
  hasMain: boolean;
  /** Goes up on every reload. */
  rev: number;
  /** Every extension is held off at once; `enabled` keeps the user's choice for this one. */
  paused: boolean;
};

/** The parts of a manifest the catalog lists. */
export type ExtensionManifest = {
  id: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  homepage?: string;
  screenshots?: string[];
  main?: string;
  capabilities: string[];
  contributes: ExtensionContributes;
};

/** One extension in the catalog (apps/extensions on GitHub). */
export type CatalogEntry = {
  folder: string;
  /** The folder's tree: changes whenever anything in it does. */
  sha: string;
  manifest: ExtensionManifest;
  /** Asset-server paths, in the manifest's order. */
  screenshots: string[];
  hasReadme: boolean;
};

export type CatalogList = {
  entries: CatalogEntry[];
  /** Why it couldn't be read just now; entries are then the last good ones. */
  error?: string;
};

export type AssetBase = {
  url: string;
  token: string;
};

export type CallAppExtensionResult = {
  ok: boolean;
  result?: unknown;
  error?: string;
};

export type InstallAppExtensionResult = {
  ok: boolean;
  /** False when the user declined. */
  installed?: boolean;
  error?: string;
  extension?: ExtensionInfo;
};

/** Runtime UI updates from Go (`appext:ui`). */
export type AppExtUiEvent = {
  extensionId?: string;
  action?: string;
  params?: Record<string, unknown>;
  /** Set when the extension waits for the user's answer. */
  requestId?: string;
};

export type ExtensionTone = "warning" | "error" | "success" | "running";

/** One coloured count on a bar item ("3" in amber). */
export type BarLabelSegment = {
  text: string;
  tone?: ExtensionTone;
};

export type BarItemRuntime = {
  label?: string;
  tone?: ExtensionTone;
  segments?: BarLabelSegment[];
  visible?: boolean;
  badge?: string;
};

export type OpenPanelState = {
  extensionId: string;
  panelId: string;
  title: string;
  entry: string;
  /** What the page gets as `context.params`; left out, an open panel keeps its own. */
  params?: Record<string, unknown>;
} | null;

export const MESSAGE_MARKER = "__qterm";

/** An extension's note after the line the cursor is on in the file viewer. */
export type LineNote = {
  extensionId: string;
  text: string;
  /** Markdown shown on hover. */
  hover?: string;
};
