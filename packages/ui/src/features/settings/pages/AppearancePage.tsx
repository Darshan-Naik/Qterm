import { IconThemePicker, ThemeCards } from "@/features/themes";
import { setLiveUsageShown } from "@/features/usage/liveUsagePref";
import { saveMotionChoice, useMotionChoice, type MotionChoice } from "@/lib/motion";
import {
  saveComposerGlow,
  setSidebarGroupBy,
  setSidebarLayout,
  setUiZoom,
  UI_ZOOM_DEFAULT,
  UI_ZOOM_MAX,
  UI_ZOOM_MIN,
  UI_ZOOM_STEP,
  useUI,
  type SidebarGroupBy,
  type SidebarLayout,
} from "@/store/ui";
import { SETTINGS, settingRowId } from "../settingsCatalog";
import { SettingRow } from "../ui/SettingRow";
import { SettingsGroup } from "../ui/SettingsGroup";
import { SettingSegmented } from "../ui/SettingSegmented";
import { SettingSwitchRow } from "../ui/SettingSwitchRow";
import { Stepper } from "../ui/Stepper";
import { ActivityRow } from "./ActivityRow";
import { ZoomHint } from "./ZoomHint";

type Option<T> = { value: T; label: string; hint: string };

const MOTION: Option<MotionChoice>[] = [
  { value: "system", label: "System", hint: "Follows Reduce Motion on this Mac." },
  { value: "full", label: "Full", hint: "Fades, slides and springs." },
  { value: "reduced", label: "Reduced", hint: "Short fades only." },
  { value: "off", label: "Off", hint: "Everything changes at once." },
];

const GROUP_BY: Option<SidebarGroupBy>[] = [
  { value: "project", label: "Project", hint: "Sessions under their projects." },
  { value: "status", label: "Status", hint: "One list: needs you, unread, working, idle." },
  { value: "recent", label: "Recent", hint: "One list, most recently active first." },
];

const LAYOUT: Option<SidebarLayout>[] = [
  { value: "grouped", label: "All projects", hint: "Every project in one list." },
  { value: "project", label: "One project", hint: "A project switcher beside one project's sessions." },
];

const hintOf = <T,>(options: Option<T>[], value: T) => options.find((o) => o.value === value)?.hint;

/** Settings › Appearance: everything here applies as it is changed. */
export function AppearancePage() {
  const motion = useMotionChoice();
  const composerGlow = useUI((s) => s.composerGlow);
  const liveUsage = useUI((s) => s.showLiveUsage);
  const groupBy = useUI((s) => s.sidebarGroupBy);
  const layout = useUI((s) => s.sidebarLayout);
  const uiZoom = useUI((s) => s.uiZoom);

  return (
    <>
      <SettingsGroup title="Look">
        <div className="flex flex-col gap-2.5 px-5 py-3.5" data-settings-row={settingRowId(SETTINGS.theme.label)}>
          <span className="text-sm font-medium">{SETTINGS.theme.label}</span>
          <ThemeCards />
        </div>
        <SettingRow setting={SETTINGS.fileIcons} control={<IconThemePicker />} />
        <SettingRow
          setting={SETTINGS.motion}
          description={hintOf(MOTION, motion)}
          control={
            <SettingSegmented setting={SETTINGS.motion} value={motion} options={MOTION} onChange={saveMotionChoice} />
          }
        />
        <ActivityRow />
        <SettingSwitchRow setting={SETTINGS.composerGlow} checked={composerGlow} onChange={saveComposerGlow} />
        <SettingSwitchRow setting={SETTINGS.liveUsage} checked={liveUsage} onChange={setLiveUsageShown} />
      </SettingsGroup>

      <SettingsGroup title="Layout">
        <SettingRow
          setting={SETTINGS.sidebarGroupBy}
          description={hintOf(GROUP_BY, groupBy)}
          control={
            <SettingSegmented
              setting={SETTINGS.sidebarGroupBy}
              value={groupBy}
              options={GROUP_BY}
              onChange={setSidebarGroupBy}
            />
          }
        />
        <SettingRow
          setting={SETTINGS.sidebarLayout}
          description={hintOf(LAYOUT, layout)}
          control={
            <SettingSegmented setting={SETTINGS.sidebarLayout} value={layout} options={LAYOUT} onChange={setSidebarLayout} />
          }
        />
        <SettingRow
          setting={SETTINGS.uiZoom}
          description={<ZoomHint />}
          control={
            <Stepper
              label={SETTINGS.uiZoom.label}
              value={uiZoom}
              step={UI_ZOOM_STEP}
              min={UI_ZOOM_MIN}
              max={UI_ZOOM_MAX}
              start={UI_ZOOM_DEFAULT}
              format={(zoom) => `${zoom}%`}
              onChange={(zoom) => void setUiZoom(zoom)}
            />
          }
        />
      </SettingsGroup>
    </>
  );
}
