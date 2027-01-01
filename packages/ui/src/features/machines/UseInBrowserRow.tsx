import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { inMacApp } from "@/engine/link";
import { errorMessage } from "@/lib/errorMessage";
import { OpenInBrowser } from "../../../wailsjs/go/main/App";
import { SETTINGS } from "@/features/settings/settingsCatalog";
import { SettingRow } from "@/features/settings/ui/SettingRow";

export function UseInBrowserRow() {
  if (!inMacApp()) return null;
  return (
    <SettingRow
      setting={SETTINGS.useInBrowser}
      control={
        <Button
          size="sm"
          variant="outline"
          onClick={() => void OpenInBrowser().catch((e) => toast.error(errorMessage(e, "Could not open the browser")))}
        >
          Open
        </Button>
      }
    />
  );
}
