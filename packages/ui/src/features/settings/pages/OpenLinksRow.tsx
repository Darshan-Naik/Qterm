import { useSyncExternalStore } from "react";
import { opensLinksInApp, setOpensLinksInApp, subscribeLinkSetting } from "@/features/browser/openLink";
import { SETTINGS } from "../settingsCatalog";
import { SettingSwitchRow } from "../ui/SettingSwitchRow";

export function OpenLinksRow() {
  const on = useSyncExternalStore(subscribeLinkSetting, opensLinksInApp, opensLinksInApp);
  return <SettingSwitchRow setting={SETTINGS.openLinksInApp} checked={on} onChange={setOpensLinksInApp} />;
}
