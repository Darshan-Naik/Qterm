import { toast } from "sonner";
import { SaveShowLiveUsage } from "../../../wailsjs/go/main/App";
import { errorMessage } from "@/lib/errorMessage";
import { createLatestSettingWriter } from "@/lib/settingsLive";
import { uiStore } from "@/store/ui";

const writeShowLiveUsage = createLatestSettingWriter<boolean>(SaveShowLiveUsage);

/** Shows or hides live usage in the title bar. */
export async function setLiveUsageShown(shown: boolean): Promise<void> {
  uiStore.set({ showLiveUsage: shown });
  try {
    await writeShowLiveUsage(shown);
  } catch (e) {
    if (uiStore.get().showLiveUsage === shown) uiStore.set({ showLiveUsage: !shown });
    toast.error(errorMessage(e, "Couldn't save that"));
  }
}

/** Hides it from the title bar itself, saying where it went. */
export function hideLiveUsage(): void {
  void setLiveUsageShown(false);
  toast("Live usage hidden", {
    description: "Turn it back on in Settings, Appearance.",
    action: { label: "Undo", onClick: () => void setLiveUsageShown(true) },
  });
}
