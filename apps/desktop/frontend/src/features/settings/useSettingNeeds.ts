import { useEffect, useMemo, useState } from "react";
import { getDictationStatus } from "@/features/dictation/api";
import { useBrowserPasswords } from "@/features/browser-passwords/useBrowserPasswords";
import { useReleaseChannel } from "@/features/provider-updates";
import { GetNotchSettings, GetOpenAtLogin, GetSystemPermissions } from "../../../wailsjs/go/main/App";
import type { SettingNeed } from "./settingsCatalog";

/** Which of the settings that not every Mac has are here, for the search to leave the rest out. */
export function useSettingNeeds(): ReadonlySet<SettingNeed> {
  const [asked, setAsked] = useState<SettingNeed[]>([]);
  const passwords = !!useBrowserPasswords().data?.available;
  const channel = !!useReleaseChannel();

  useEffect(() => {
    let alive = true;
    const here = (need: SettingNeed, answer: Promise<boolean>) => answer.then((yes) => (yes ? [need] : [])).catch(() => []);
    void Promise.all([
      here("notch", GetNotchSettings().then((s) => s.available)),
      here("openAtLogin", GetOpenAtLogin().then((s) => s.supported)),
      here("notifications", GetSystemPermissions().then((p) => !!p.notifications && p.notifications !== "unsupported")),
      here("dictation", getDictationStatus().then((s) => s.available && s.supported)),
    ]).then((found) => {
      if (alive) setAsked(found.flat());
    });
    return () => {
      alive = false;
    };
  }, []);

  return useMemo(() => {
    const has = new Set(asked);
    if (passwords) has.add("passwords");
    if (channel) has.add("releaseChannel");
    return has;
  }, [asked, passwords, channel]);
}
