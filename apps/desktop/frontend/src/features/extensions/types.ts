export type ExtensionSource = {
  kind: string; // builtin | user | link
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
};

export type ExtensionTool = {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
};

export type ExtensionContributes = {
  titleBar?: ExtensionBarItem[];
  bottomBar?: ExtensionBottomBarItem[];
  sidebar?: ExtensionSidebarView[];
  commands?: ExtensionCommand[];
  settings?: ExtensionSetting[];
  panels?: ExtensionPanel[];
  windows?: ExtensionWindow[];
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
};

export type BarItemRuntime = {
  label?: string;
  tone?: string;
  visible?: boolean;
};

export const MESSAGE_MARKER = "__qterm";
