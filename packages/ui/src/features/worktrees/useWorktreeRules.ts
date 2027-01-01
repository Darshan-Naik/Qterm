import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { errorMessage } from "@/lib/errorMessage";
import { trackSettingWrite } from "@/lib/settingsLive";
import { GetConfig, SaveWorktreeCleanup } from "../../../wailsjs/go/main/App";

export type WorktreeRules = { merged: boolean; unchanged: boolean; /** 0 is off. */ inactiveDays: number };
export type LastCleanup = { at: number; removed: { project: string; branch: string }[] };

const NONE: WorktreeRules = { merged: false, unchanged: false, inactiveDays: 0 };

/** Which worktrees go by themselves, and what went last. */
export function useWorktreeRules() {
  const [rules, setRules] = useState(NONE);
  const [last, setLast] = useState<LastCleanup | null>(null);
  const refresh = useCallback(() => {
    void GetConfig()
      .then(({ worktreeCleanup: r, worktreeCleanupLast: l }) => {
        setRules({ merged: !!r?.merged, unchanged: !!r?.unchanged, inactiveDays: r?.inactiveDays ?? 0 });
        setLast(l ? { at: l.at, removed: l.removed ?? [] } : null);
      })
      .catch(() => undefined);
  }, []);
  useEffect(refresh, [refresh]);
  useSettingsChanged(refresh);

  const save = async (change: Partial<WorktreeRules>) => {
    const before = rules;
    const next = { ...rules, ...change };
    setRules(next);
    try {
      await trackSettingWrite(() => SaveWorktreeCleanup(next));
    } catch (e) {
      setRules(before);
      toast.error(errorMessage(e, "Couldn't save the setting"));
    }
  };
  return { rules, last, save };
}
