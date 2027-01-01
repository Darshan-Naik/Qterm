import { createLatestSettingWriter, trackSettingWrite } from "@/lib/settingsLive";
import {
  FONT_SIZE_DEFAULT,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  NOTIFY_COMMAND_MIN_MAX,
  NOTIFY_COMMAND_MIN_MIN,
  saveNotifyPrefs,
  uiStore,
  useUI,
} from "@/store/ui";
import { SaveFontSize, SaveShell } from "../../../../wailsjs/go/main/App";
import { SETTINGS } from "../settingsCatalog";
import { PillSelect } from "../ui/PillSelect";
import { SettingRow } from "../ui/SettingRow";
import { SettingsGroup } from "../ui/SettingsGroup";
import { SettingSwitchRow } from "../ui/SettingSwitchRow";
import { SettingTextInput } from "../ui/SettingTextInput";
import { Stepper } from "../ui/Stepper";

const writeFontSize = createLatestSettingWriter<number>(SaveFontSize);

const saveFontSize = (fontSize: number) => {
  uiStore.set({ fontSize });
  void writeFontSize(fontSize);
};

const saveNotify = (on: boolean, minSec: number) => saveNotifyPrefs(uiStore.get().notifyAgent, on, minSec);

/** The lengths to pick from, with one saved some other way among them. */
const secondsWith = (current: number) =>
  [...new Set([NOTIFY_COMMAND_MIN_MIN, 5, 8, 15, 30, 60, NOTIFY_COMMAND_MIN_MAX, current])]
    .sort((a, b) => a - b)
    .map((sec) => ({ value: String(sec), label: `${sec} seconds` }));

/** Settings › Terminal. */
export function TerminalPage() {
  const fontSize = useUI((s) => s.fontSize);
  const shell = useUI((s) => s.shell);
  const notifyCommand = useUI((s) => s.notifyCommand);
  const minSec = useUI((s) => s.notifyCommandMinSec);

  return (
    <>
      <SettingsGroup>
        <SettingRow
          setting={SETTINGS.codeFontSize}
          description={
            <>
              {SETTINGS.codeFontSize.description}{" "}
              <span className="font-mono text-foreground/80" style={{ fontSize }}>
                const preview = 1;
              </span>
            </>
          }
          control={
            <Stepper
              label={SETTINGS.codeFontSize.label}
              value={fontSize}
              step={1}
              min={FONT_SIZE_MIN}
              max={FONT_SIZE_MAX}
              start={FONT_SIZE_DEFAULT}
              format={(size) => `${size}px`}
              onChange={saveFontSize}
            />
          }
        />
        <SettingRow
          setting={SETTINGS.shell}
          control={
            <SettingTextInput
              label={SETTINGS.shell.label}
              value={shell}
              placeholder="/bin/zsh"
              onSave={async (next) => {
                const prev = uiStore.get().shell;
                uiStore.set({ shell: next });
                try {
                  await trackSettingWrite(() => SaveShell(next));
                } catch (e) {
                  if (uiStore.get().shell === next) uiStore.set({ shell: prev });
                  throw e;
                }
              }}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Alerts">
        <SettingSwitchRow
          setting={SETTINGS.notifyCommand}
          checked={notifyCommand}
          onChange={(on) => saveNotify(on, minSec)}
        />
        <SettingRow
          setting={SETTINGS.notifyCommandMinSec}
          control={
            <PillSelect
              value={String(minSec)}
              options={secondsWith(minSec)}
              onChange={(sec) => void saveNotify(notifyCommand, Number(sec))}
            />
          }
        />
      </SettingsGroup>
    </>
  );
}
