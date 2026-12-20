import { useMemo } from "react";
import {
  BarChart3,
  Bot,
  Clock,
  Command,
  FolderPlus,
  History,
  Layers,
  ListTree,
  Palette,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { addProjectFolder } from "@/lib/menuActions";
import { openNewBot } from "@/features/bots/BotsSection";
import { openNewAutomation } from "@/features/automations";
import {
  openSettings,
  setSidebarGroupBy,
  SIDEBAR_GROUP_BY_OPTIONS,
  uiStore,
  useUI,
  type SidebarGroupBy,
} from "@/store/ui";
import { applyThemeChoice, BUILTIN_THEMES, useThemeChoices } from "@/features/extensions/themeChoices";

export type AppMenuLeaf = {
  id: string;
  label: string;
  icon?: LucideIcon;
  checked?: boolean;
  /** Checkable choices keep the menu open so the change can be seen. */
  keepOpen?: boolean;
  /** Starts a new group within a submenu. */
  separatorBefore?: boolean;
  onSelect: () => void;
};

export type AppMenuEntry =
  | ({ kind: "item" } & AppMenuLeaf)
  | { kind: "separator"; id: string }
  | { kind: "sub"; id: string; label: string; icon: LucideIcon; items: AppMenuLeaf[] };

const GROUP_BY_LABELS: Record<SidebarGroupBy, string> = {
  project: "Project",
  status: "Status",
  recent: "Recent",
};

const CLOSED_OVERLAYS = {
  paletteOpen: false,
  quickOpen: false,
  agentSessionsOpen: false,
  snippetsOpen: false,
  terminalFindOpen: false,
} as const;

/**
 * The app menu's one item list. The sidebar shows it on right-click and
 * behind its menu button, so the two can't drift apart.
 */
export function useAppMenuEntries(): AppMenuEntry[] {
  const { current: theme, extensions: extensionThemes } = useThemeChoices();
  const groupBy = useUI((s) => s.sidebarGroupBy);
  const layout = useUI((s) => s.sidebarLayout);
  // Project groups only exist in the all-projects tree.
  const showsGroups = layout === "grouped" && groupBy === "project";

  return useMemo<AppMenuEntry[]>(
    () => [
      {
        kind: "item",
        id: "add-project",
        label: "Add project…",
        icon: FolderPlus,
        onSelect: () => void addProjectFolder(),
      },
      ...(showsGroups
        ? [
            {
              kind: "item" as const,
              id: "new-group",
              label: "New project group…",
              icon: Layers,
              onSelect: () => window.dispatchEvent(new CustomEvent("qterm:new-project-group")),
            },
          ]
        : []),
      { kind: "separator", id: "sep-new" },
      { kind: "item", id: "new-bot", label: "New bot…", icon: Bot, onSelect: () => openNewBot() },
      {
        kind: "item",
        id: "new-automation",
        label: "New automation…",
        icon: Clock,
        onSelect: () => openNewAutomation(""),
      },
      {
        kind: "item",
        id: "history",
        label: "Session history",
        icon: History,
        onSelect: () => uiStore.set({ ...CLOSED_OVERLAYS, agentSessionsOpen: true }),
      },
      {
        kind: "item",
        id: "usage",
        label: "Usage",
        icon: BarChart3,
        onSelect: () => uiStore.set({ usageModalOpen: true }),
      },
      { kind: "separator", id: "sep-view" },
      {
        kind: "item",
        id: "palette",
        label: "Command palette…",
        icon: Command,
        onSelect: () => uiStore.set({ ...CLOSED_OVERLAYS, paletteOpen: true }),
      },
      {
        kind: "sub",
        id: "group-by",
        label: "Group by",
        icon: ListTree,
        items: SIDEBAR_GROUP_BY_OPTIONS.map((value) => ({
          id: value,
          label: GROUP_BY_LABELS[value],
          checked: groupBy === value,
          keepOpen: true,
          onSelect: () => setSidebarGroupBy(value),
        })),
      },
      {
        kind: "sub",
        id: "theme",
        label: "Theme",
        icon: Palette,
        items: [
          ...BUILTIN_THEMES.map(({ id, label, icon }) => ({
            id,
            label,
            icon,
            checked: theme === id,
            keepOpen: true,
            onSelect: () => applyThemeChoice(id),
          })),
          ...extensionThemes.map(({ key, label }, i) => ({
            id: key,
            label,
            icon: Palette,
            checked: theme === key,
            keepOpen: true,
            separatorBefore: i === 0,
            onSelect: () => applyThemeChoice(key),
          })),
        ],
      },
      { kind: "separator", id: "sep-settings" },
      {
        kind: "item",
        id: "settings",
        label: "Settings…",
        icon: Settings,
        onSelect: () => openSettings(),
      },
    ],
    [theme, extensionThemes, groupBy, showsGroups]
  );
}
