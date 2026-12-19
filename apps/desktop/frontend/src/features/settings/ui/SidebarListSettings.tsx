import {
  setSidebarGroupBy,
  setSidebarLayout,
  useUI,
  type SidebarGroupBy,
  type SidebarLayout,
} from "@/store/ui";
import { SectionLabel } from "./SectionLabel";
import { SettingCard } from "./SettingCard";
import { SettingRow } from "./SettingRow";
import { PillSelect } from "./PillSelect";

const GROUP_BY_OPTIONS: { value: SidebarGroupBy; label: string; hint: string }[] = [
  { value: "project", label: "Project", hint: "Sessions under their projects." },
  { value: "status", label: "Status", hint: "One list: needs you, unread, working, idle." },
  { value: "recent", label: "Recent", hint: "One list, most recently active first." },
];

const LAYOUT_OPTIONS: { value: SidebarLayout; label: string; hint: string }[] = [
  { value: "grouped", label: "All projects", hint: "Every project in one list." },
  { value: "project", label: "One project", hint: "A project switcher beside one project's sessions." },
];

/** How the left sidebar lists sessions. */
export function SidebarListSettings() {
  const groupBy = useUI((s) => s.sidebarGroupBy);
  const layout = useUI((s) => s.sidebarLayout);
  return (
    <div className="mt-6">
      <SectionLabel>Sidebar</SectionLabel>
      <SettingCard>
        <SettingRow
          title="Group sessions by"
          description={GROUP_BY_OPTIONS.find((o) => o.value === groupBy)?.hint}
          control={
            <PillSelect
              value={groupBy}
              options={GROUP_BY_OPTIONS}
              onChange={(v) => setSidebarGroupBy(v as SidebarGroupBy)}
            />
          }
        />
        <SettingRow
          title="Sidebar layout"
          description={LAYOUT_OPTIONS.find((o) => o.value === layout)?.hint}
          control={
            <PillSelect
              value={layout}
              options={LAYOUT_OPTIONS}
              onChange={(v) => setSidebarLayout(v as SidebarLayout)}
            />
          }
        />
      </SettingCard>
    </div>
  );
}
