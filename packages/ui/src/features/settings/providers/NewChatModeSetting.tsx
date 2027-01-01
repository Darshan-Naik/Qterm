import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ComposerModePicker } from "@/features/chat/composer/ComposerModePicker";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { trackSettingWrite } from "@/lib/settingsLive";
import { GetConfig, SaveNewChatMode } from "../../../../wailsjs/go/main/App";

/** The mode every new chat starts in, whichever agent it is with. */
export function NewChatModeSetting() {
  const [mode, setMode] = useState("");
  const refresh = useCallback(() => {
    void GetConfig()
      .then((cfg) => setMode(cfg.newChatMode ?? ""))
      .catch(() => undefined);
  }, []);
  useEffect(refresh, [refresh]);
  useSettingsChanged(refresh);

  const change = async (next: string) => {
    if (next === mode) return;
    if (next === "full-access") {
      const ok = await confirm({
        title: "Start every new chat with full access?",
        description:
          "Agents then edit files and run any command on this Mac without asking you first. You can still turn a chat down to less in its message box.",
        confirmLabel: "Use full access",
        careful: true,
      });
      if (!ok) return;
    }
    const before = mode;
    setMode(next);
    try {
      await trackSettingWrite(() => SaveNewChatMode(next));
    } catch (e) {
      setMode(before);
      toast.error(errorMessage(e, "Couldn't save the setting"));
    }
  };

  return <ComposerModePicker mode={mode || undefined} unsetLabel="As last picked" onChange={(next) => void change(next)} />;
}
