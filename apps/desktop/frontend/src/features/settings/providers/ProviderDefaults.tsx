import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Segmented } from "@/components/ui/segmented";
import { CHANNEL_OPTIONS, useReleaseChannel } from "@/features/provider-updates";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { errorMessage } from "@/lib/errorMessage";
import { GetConfig, SaveDefaultSessionView } from "../../../../wailsjs/go/main/App";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";

type SessionView = "chat" | "cli";

const VIEWS: readonly { value: SessionView; label: string }[] = [
  { value: "chat", label: "Chat" },
  { value: "cli", label: "Terminal" },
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

  const changeView = (next: SessionView) => {
    const before = view;
    setView(next);
    void SaveDefaultSessionView(next).catch((e) => {
      setView(before);
      toast.error(errorMessage(e, "Couldn't save that"));
    });
  };

  return (
    <div>
      <SectionLabel>Defaults</SectionLabel>
      <SettingCard>
        <SettingRow
          title="New sessions open as"
          description="Agents without a chat view always open in the terminal."
          control={<Segmented label="New sessions open as" value={view} options={VIEWS} onChange={changeView} />}
        />
        {release ? (
          <SettingRow
            title="CLI release channel"
            description="Stable trails the newest release by a few days."
            control={
              <Segmented
                label="CLI release channel"
                value={release.channel}
                options={CHANNEL_OPTIONS}
                disabled={release.busy}
                onChange={(next) => void release.change(next)}
              />
            }
          />
        ) : null}
      </SettingCard>
    </div>
  );
}
