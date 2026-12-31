import { invalidateQuery } from "qortex-query-react";
import { readLinkSetting } from "@/features/browser/openLink";
import { editorAutoSave } from "@/features/files/autoSavePref";
import { followSettingsLive, notifySettingsRefreshes } from "@/lib/settingsLive";
import { applySavedSettings } from "@/store/ui";
import { GetConfig, ReportWindowSetting } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";

/** The one switch this window keeps itself, by the name agents know it by (app_settings.go). */
const AUTO_SAVE = "editorAutoSave";

/** Settings that are read through a query rather than the store. */
const QUERIES = [
  ["config"],
  ["install-updates-when-idle"],
  ["app-release-channel"],
  ["provider-updates"],
  ["plugin-auto-update"],
] as const;

/** Keeps this window on the settings when something else changes them: an agent, say. */
export function followSettings(): () => void {
  const reportAutoSave = () => void ReportWindowSetting(AUTO_SAVE, editorAutoSave.get()).catch(() => undefined);
  reportAutoSave();
  const follower = followSettingsLive({
    read: () => GetConfig(),
    apply: (cfg) => {
      applySavedSettings(cfg);
      readLinkSetting();
      for (const key of QUERIES) invalidateQuery([...key]);
      notifySettingsRefreshes();
    },
  });
  const offs = [
    editorAutoSave.subscribe(reportAutoSave),
    EventsOn("app:window-setting", (change?: { key?: string; on?: boolean }) => {
      if (change?.key === AUTO_SAVE) editorAutoSave.set(!!change.on);
    }),
    EventsOn("settings:changed", () => follower.notifyChanged()),
    () => follower.dispose(),
  ];
  return () => offs.forEach((off) => off?.());
}
