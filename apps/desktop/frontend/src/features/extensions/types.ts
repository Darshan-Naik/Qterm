export type ExtensionSource = {
  kind: string; // builtin | user | link | url
  location: string;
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

export type ExtensionTheme = {
  id: string;
  label: string;
  base: string;
  colors: Record<string, string>;
  terminal?: Record<string, string>;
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
  states: Record<string, string>;
};

export type ExtensionTool = {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
};

export type ExtensionContributes = {
  themes?: ExtensionTheme[];
  styles?: ExtensionStyle[];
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
  capabilities: string[];
  granted: string[];
  /** none | running | stopped | needs-approval | failed */
  background: string;
  contributes: ExtensionContributes;
  logs: ExtensionLogLine[];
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
  error?: string;
};

/** Runtime UI updates from Go (`appext:ui`). */
export type AppExtUiEvent = {
  extensionId?: string;
  extensionID?: string;
  action?: string;
  params?: Record<string, unknown>;
  item?: string;
  text?: string;
  tone?: string;
  visible?: boolean;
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
} | null;

export type OpenDialogState = {
  extensionId: string;
  dialogId: string;
  title: string;
  entry: string;
  width?: number;
  height?: number;
} | null;

export const MESSAGE_MARKER = "__qterm";
