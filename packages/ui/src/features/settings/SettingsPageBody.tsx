import type { ComponentType } from "react";
import { lazyPart, type LazyPart } from "@/lib/lazyPart";
import type { SettingsPage } from "@/store/ui";

/** A page by its export's name, loaded when it is first opened. */
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazyPart(() => load().then((m) => m[name]));

const PAGES: Record<SettingsPage, LazyPart<object>> = {
  general: page(() => import("./pages/GeneralPage"), "GeneralPage"),
  updates: page(() => import("@/features/updates/UpdatesPage"), "UpdatesPage"),
  account: page(() => import("./pages/AccountPage"), "AccountPage"),
  appearance: page(() => import("./pages/AppearancePage"), "AppearancePage"),
  permissions: page(() => import("./pages/PermissionsPage"), "PermissionsPage"),
  shortcuts: page(() => import("./pages/ShortcutsPage"), "ShortcutsPage"),
  snippets: page(() => import("./pages/SnippetsPage"), "SnippetsPage"),
  extensions: page(() => import("@/features/extensions/ExtensionsPage"), "ExtensionsPage"),
  agent: page(() => import("./pages/AgentPage"), "AgentPage"),
  mcp: page(() => import("@/features/shared-mcp/SharedMcpPage"), "SharedMcpPage"),
  instructions: page(() => import("./pages/InstructionsPage"), "InstructionsPage"),
  memory: page(() => import("./pages/MemoryPage"), "MemoryPage"),
  machines: page(() => import("@/features/machines/MachinesPage"), "MachinesPage"),
  orchestrators: page(() => import("./pages/OrchestratorsPage"), "OrchestratorsPage"),
  browser: page(() => import("./pages/BrowserPage"), "BrowserPage"),
  worktrees: page(() => import("@/features/worktrees"), "WorktreesPage"),
  terminal: page(() => import("./pages/TerminalPage"), "TerminalPage"),
};

export function SettingsPageBody({ id }: { id: SettingsPage }) {
  const Page = PAGES[id];
  return <Page />;
}

/** Every page's code, so that going from one to the next never shows an empty one. */
export function warmSettingsPages() {
  for (const it of Object.values(PAGES)) void it.warm().catch(() => undefined);
}
