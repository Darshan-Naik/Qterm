import { lazy, type ComponentType } from "react";
import type { SettingsPage } from "@/store/ui";

/** A page by its export's name, loaded when it is first opened. */
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));

const PAGES: Record<SettingsPage, ComponentType> = {
  general: page(() => import("./pages/GeneralPage"), "GeneralPage"),
  updates: page(() => import("@/features/updates/UpdatesPage"), "UpdatesPage"),
  account: page(() => import("./pages/AccountPage"), "AccountPage"),
  appearance: page(() => import("./pages/AppearancePage"), "AppearancePage"),
  permissions: page(() => import("./pages/PermissionsPage"), "PermissionsPage"),
  shortcuts: page(() => import("./pages/ShortcutsPage"), "ShortcutsPage"),
  snippets: page(() => import("./pages/SnippetsPage"), "SnippetsPage"),
  extensions: page(() => import("@/features/extensions/ExtensionsPage"), "ExtensionsPage"),
  agent: page(() => import("./pages/AgentPage"), "AgentPage"),
  instructions: page(() => import("./pages/InstructionsPage"), "InstructionsPage"),
  memory: page(() => import("./pages/MemoryPage"), "MemoryPage"),
  orchestrators: page(() => import("./pages/OrchestratorsPage"), "OrchestratorsPage"),
  browser: page(() => import("./pages/BrowserPage"), "BrowserPage"),
  terminal: page(() => import("./pages/TerminalPage"), "TerminalPage"),
};

export function SettingsPageBody({ id }: { id: SettingsPage }) {
  const Page = PAGES[id];
  return <Page />;
}
