import { KEEP_AWAKE_OPTIONS, setKeepAwakeMode, useKeepAwake, type KeepAwakeMode } from "@/features/keep-awake";
import { editorAutoSave } from "@/features/files/autoSavePref";
import {
  saveBotBubbles,
  saveConfirmQuitWhileWorking,
  saveMenuBarIcon,
  saveNotifyPrefs,
  saveResumeAfterLimit,
  uiStore,
  useUI,
} from "@/store/ui";
import { SETTINGS } from "../settingsCatalog";
import { UseInBrowserRow } from "./UseInBrowserRow";
import { SettingRow } from "../ui/SettingRow";
import { SettingsGroup } from "../ui/SettingsGroup";
import { SettingSegmented } from "../ui/SettingSegmented";
import { SettingSwitchRow } from "../ui/SettingSwitchRow";
import { NotchRow } from "./NotchRow";
import { OpenAtLoginRow } from "./OpenAtLoginRow";

/** Settings › General: how the app behaves around the agents. */
export function GeneralPage() {
  const confirmQuit = useUI((s) => s.confirmQuitWhileWorking);
  const resumeAfterLimit = useUI((s) => s.resumeAfterLimit);
  const notifyAgent = useUI((s) => s.notifyAgent);
  const menuBarIcon = useUI((s) => s.menuBarIcon);
  const botBubbles = useUI((s) => s.botBubbles);
  const autoSave = editorAutoSave.useValue();
  const keepAwake = useKeepAwake();

  return (
    <>
      <SettingsGroup title="App">
        <SettingSwitchRow setting={SETTINGS.confirmQuit} checked={confirmQuit} onChange={saveConfirmQuitWhileWorking} />
        <SettingSwitchRow setting={SETTINGS.resumeAfterLimit} checked={resumeAfterLimit} onChange={saveResumeAfterLimit} />
        <SettingSwitchRow setting={SETTINGS.autoSave} checked={autoSave} onChange={editorAutoSave.set} />
        <UseInBrowserRow />
        <OpenAtLoginRow />
        <SettingRow
          setting={SETTINGS.keepAwake}
          control={
            <SettingSegmented
              setting={SETTINGS.keepAwake}
              value={keepAwake.mode}
              options={KEEP_AWAKE_OPTIONS}
              onChange={(mode: KeepAwakeMode) => setKeepAwakeMode(mode)}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Agent activity">
        <SettingSwitchRow
          setting={SETTINGS.notifyAgent}
          checked={notifyAgent}
          onChange={(on) => {
            const s = uiStore.get();
            return saveNotifyPrefs(on, s.notifyCommand, s.notifyCommandMinSec);
          }}
        />
        <SettingSwitchRow setting={SETTINGS.menuBarIcon} checked={menuBarIcon} onChange={saveMenuBarIcon} />
        <NotchRow />
        <SettingSwitchRow setting={SETTINGS.botBubbles} checked={botBubbles} onChange={saveBotBubbles} />
      </SettingsGroup>
    </>
  );
}
