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
  Server,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { addProjectFolder } from "@/lib/menuActions";
import { dispatchNewBot } from "@/lib/workspaceEvents";
import { listMachine } from "@/features/machines";
import { useMachines } from "@/lib/machines";
import { applyThemeChoice, useThemeChoices } from "@/features/themes";
import { openNewSchedule } from "@/features/schedules";
import {
  openSettings,
  setSidebarGroupBy,
  SIDEBAR_GROUP_BY_OPTIONS,
  uiStore,
  useUI,
  type SidebarGroupBy,
} from "@/store/ui";

export type AppMenuLeaf = {
  id: string;
  label: string;
  icon?: LucideIcon;
  checked?: boolean;
  /** Checkable choices keep the menu open so the change can be seen. */
  keepOpen?: boolean;
  /** Drawn after a divider. */
  startsSection?: boolean;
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

import { glideSidebar } from "./glideSidebar";

const CLOSED_OVERLAYS = {
  paletteOpen: false,
  quickOpen: false,
  agentSessionsOpen: false,
  snippetsOpen: false,
  sessionSearchOpen: false,
  terminalFindOpen: false,
} as const;

/**
 * The app menu's one item list. The sidebar shows it on right-click and
 * behind its menu button, so the two can't drift apart.
 */
export function useAppMenuEntries(): AppMenuEntry[] {
  const themes = useThemeChoices();
  const groupBy = useUI((s) => s.sidebarGroupBy);
  const layout = useUI((s) => s.sidebarLayout);
  // Project groups only exist in the all-projects tree.
  const showsGroups = layout === "grouped" && groupBy === "project";

  const machines = useMachines();

  return useMemo<AppMenuEntry[]>(
    () => [
      {
        kind: "item",
        id: "add-project",
        label: "Add project",
        icon: FolderPlus,
        onSelect: () => void addProjectFolder(),
      },
      ...(showsGroups
        ? [
            {
              kind: "item" as const,
              id: "new-group",
              label: "New project group",
              icon: Layers,
              onSelect: () => window.dispatchEvent(new CustomEvent("qterm:new-project-group")),
            },
          ]
        : []),
      { kind: "separator", id: "sep-new" },
      { kind: "item", id: "new-bot", label: "New bot", icon: Bot, onSelect: () => dispatchNewBot() },
      {
        kind: "item",
        id: "new-schedule",
        label: "New schedule",
        icon: Clock,
        onSelect: () => openNewSchedule(""),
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
        label: "Command palette",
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
          onSelect: () => glideSidebar(() => setSidebarGroupBy(value)),
        })),
      },
      ...(machines.length > 0
        ? [
            {
              kind: "sub" as const,
              id: "machines",
              label: "Machines",
              icon: Server,
              // Only what the sidebar lists: one left out stays connected and at work.
              items: machines.map((m) => ({
                id: m.id,
                label: m.name,
                checked: !m.hidden,
                keepOpen: true,
                onSelect: () => listMachine(m, !!m.hidden),
              })),
            },
          ]
        : []),
      {
        kind: "sub",
        id: "theme",
        label: "Theme",
        icon: Palette,
        items: [...themes.builtin, ...themes.extensions].map(({ key, label, icon }, index) => ({
          id: key,
          label,
          icon,
          checked: themes.current === key,
          startsSection: index > 0 && index === themes.builtin.length,
          keepOpen: true,
          onSelect: () => applyThemeChoice(key),
        })),
      },
      { kind: "separator", id: "sep-settings" },
      {
        kind: "item",
        id: "settings",
        label: "Settings",
        icon: Settings,
        onSelect: () => openSettings(),
      },
    ],
    [themes, groupBy, showsGroups, machines]
  );
}
