import { useCallback, useEffect, useState } from "react";
import { CHANNEL_OPTIONS, useReleaseChannel } from "@/features/provider-updates";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { trackSettingWrite } from "@/lib/settingsLive";
import { GetConfig, SaveDefaultSessionView } from "../../../../wailsjs/go/main/App";
import { CommitMessageSetting } from "./CommitMessageSetting";
import { NewChatModeSetting } from "./NewChatModeSetting";
import { SETTINGS } from "../settingsCatalog";
import { SettingsGroup } from "../ui/SettingsGroup";
import { SettingRow } from "../ui/SettingRow";
import { SettingSegmented } from "../ui/SettingSegmented";

type SessionView = "chat" | "cli";

const VIEWS: readonly { value: SessionView; label: string; hint: string }[] = [
  { value: "chat", label: "Chat", hint: "The conversation in the app’s own view" },
  { value: "cli", label: "Terminal", hint: "The agent’s own interface in a terminal" },
];

/** Choices every agent shares. */
export function ProviderDefaults() {
  const [view, setView] = useState<SessionView>("chat");
  const release = useReleaseChannel();

  const refresh = useCallback(() => {
    void GetConfig()
      .then((cfg) => setView(cfg.defaultSessionView === "cli" ? "cli" : "chat"))
      .catch(() => undefined);
  }, []);
  useEffect(refresh, [refresh]);
  useSettingsChanged(refresh);

  const changeView = async (next: SessionView) => {
    setView(next);
    try {
      await trackSettingWrite(() => SaveDefaultSessionView(next));
    } catch (e) {
      setView(view);
      throw e;
    }
  };

  return (
    <SettingsGroup title="Defaults">
      <SettingRow
        setting={SETTINGS.defaultSessionView}
        control={
          <SettingSegmented setting={SETTINGS.defaultSessionView} value={view} options={VIEWS} onChange={changeView} />
        }
      />
      <SettingRow setting={SETTINGS.newChatMode} control={<NewChatModeSetting />} />
      <SettingRow setting={SETTINGS.commitMessages} control={<CommitMessageSetting />} />
      {release ? (
        <SettingRow
          setting={SETTINGS.cliReleaseChannel}
          control={
            <SettingSegmented
              setting={SETTINGS.cliReleaseChannel}
              value={release.channel}
              options={CHANNEL_OPTIONS}
              disabled={release.busy}
              onChange={release.change}
            />
          }
        />
      ) : null}
    </SettingsGroup>
  );
}
