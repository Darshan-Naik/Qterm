import { useSyncExternalStore } from "react";
import { Switch } from "@/components/ui/switch";
import { opensLinksInApp, setOpensLinksInApp, subscribeLinkSetting } from "@/features/browser/openLink";
import { SettingRow } from "../ui/SettingRow";

export function OpenLinksRow() {
  const on = useSyncExternalStore(subscribeLinkSetting, opensLinksInApp, opensLinksInApp);
  return (
    <SettingRow
      title="Open links in the built-in browser"
      description="Links in chat and terminals. Shift-click opens the other browser."
      control={<Switch checked={on} onCheckedChange={(next) => void setOpensLinksInApp(next)} />}
    />
  );
}
