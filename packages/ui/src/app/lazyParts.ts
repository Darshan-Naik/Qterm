import { lazyPart } from "@/lib/lazyPart";

// What only shows when it is asked for, so it isn't loaded with the window. The
// warm-up loads all of it once the window is idle (warmUp.ts).

export const SettingsMode = lazyPart(() => import("@/features/settings").then((m) => m.SettingsMode));
export const CommandPalette = lazyPart(() => import("@/features/palette/CommandPalette").then((m) => m.CommandPalette));
export const QuickOpen = lazyPart(() => import("@/features/palette/QuickOpen").then((m) => m.QuickOpen));
export const ProjectPicker = lazyPart(() => import("@/features/palette/ProjectPicker").then((m) => m.ProjectPicker));
export const AgentSessions = lazyPart(() => import("@/features/palette/AgentSessions").then((m) => m.AgentSessions));
export const SessionSearch = lazyPart(() => import("@/features/palette/SessionSearch").then((m) => m.SessionSearch));
export const SnippetPalette = lazyPart(() => import("@/features/palette/SnippetPalette").then((m) => m.SnippetPalette));
export const UsagesPanel = lazyPart(() => import("@/features/files/navigation/UsagesPanel").then((m) => m.UsagesPanel));
export const McpLogDialog = lazyPart(() => import("@/features/session-inspector/McpLogDialog").then((m) => m.McpLogDialog));
export const AboutDialog = lazyPart(() => import("@/features/about/AboutDialog").then((m) => m.AboutDialog));
export const UsageModal = lazyPart(() => import("@/features/usage/UsageModal").then((m) => m.UsageModal));

const PARTS = [
  CommandPalette,
  QuickOpen,
  SessionSearch,
  SettingsMode,
  ProjectPicker,
  SnippetPalette,
  AgentSessions,
  UsageModal,
  AboutDialog,
  UsagesPanel,
  McpLogDialog,
];

/** One small load per idle moment. */
export const partWarmUps = PARTS.map((part) => () => part.warm());
