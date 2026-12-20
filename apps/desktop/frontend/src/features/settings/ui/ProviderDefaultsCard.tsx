import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  DefaultSessionView,
  SaveDefaultSessionView,
  SetProviderReleaseChannel,
} from "../../../../wailsjs/go/main/App";
import { errorMessage } from "@/lib/errorMessage";
import { useProviderUpdates } from "@/features/provider-updates";
import { SettingCard } from "./SettingCard";
import { SettingRow } from "./SettingRow";
import { SegmentedChoice } from "./SegmentedChoice";

const VIEW_OPTIONS = [
  { value: "chat", label: "Chat" },
  { value: "cli", label: "Terminal" },
];

const CHANNEL_OPTIONS = [
  { value: "stable", label: "Stable" },
  { value: "latest", label: "Latest" },
];

/** Settings › Providers defaults: how sessions open, and which CLI releases to follow. */
export function ProviderDefaultsCard() {
  const [view, setView] = useState<string | null>(null);
  const updates = useProviderUpdates();
  const [savingChannel, setSavingChannel] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void DefaultSessionView()
      .then((v) => !cancelled && setView(v === "cli" ? "cli" : "chat"))
      .catch(() => !cancelled && setView("chat"));
    return () => {
      cancelled = true;
    };
  }, []);

  // Only CLIs whose own updater follows a channel have one to pick.
  const withChannel = useMemo(
    () => (updates.data?.providers ?? []).filter((p) => p.installed && p.releaseChannel),
    [updates.data?.providers]
  );
  const channel = withChannel[0]?.releaseChannel ?? "";

  const changeView = (next: string) => {
    const prev = view;
    setView(next);
    void SaveDefaultSessionView(next).catch((e) => {
      setView(prev);
      toast.error(errorMessage(e, "Couldn't save"));
    });
  };

  const changeChannel = async (next: string) => {
    if (savingChannel || next === channel) return;
    setSavingChannel(true);
    try {
      await Promise.all(withChannel.map((p) => SetProviderReleaseChannel(p.adapterId, next)));
      toast.success(`Agent CLIs now follow ${next} releases`);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't change the release channel"));
    } finally {
      setSavingChannel(false);
    }
  };

  return (
    <SettingCard>
      <SettingRow
        title="New sessions open as"
        description="Agents without a chat view always open in the terminal."
        control={
          <SegmentedChoice
            label="How new sessions open"
            value={view ?? "chat"}
            options={VIEW_OPTIONS}
            onChange={changeView}
          />
        }
      />
      {channel ? (
        <SettingRow
          title="CLI release channel"
          control={
            <SegmentedChoice
              label="CLI release channel"
              value={channel}
              options={CHANNEL_OPTIONS}
              disabled={savingChannel}
              onChange={(next) => void changeChannel(next)}
            />
          }
        />
      ) : null}
    </SettingCard>
  );
}
