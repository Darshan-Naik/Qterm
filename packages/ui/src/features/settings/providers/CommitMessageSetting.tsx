import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AgentModelPicker, type AgentPick } from "@/features/agent-choices";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { errorMessage } from "@/lib/errorMessage";
import { trackSettingWrite } from "@/lib/settingsLive";
import { CommitMessageAgents, GetConfig, SaveCommitMessageAgent } from "../../../../wailsjs/go/main/App";

/** Who writes commit messages, on which model. None picked is the default agent, on a quick one. */
export function CommitMessageSetting() {
  const { adapters } = useInstalledAdapters();
  const [able, setAble] = useState<readonly string[]>([]);
  const [pick, setPick] = useState<AgentPick | null>(null);
  const agents = useMemo(() => adapters.filter((a) => a.installed && able.includes(a.id)), [adapters, able]);

  const refresh = useCallback(() => {
    void GetConfig()
      .then(({ commitMessages: c }) =>
        setPick(c?.adapterId ? { adapterId: c.adapterId, model: c.model || undefined, effort: c.effort || undefined } : null)
      )
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    refresh();
    void CommitMessageAgents()
      .then((ids) => setAble(ids ?? []))
      .catch(() => undefined);
  }, [refresh]);
  useSettingsChanged(refresh);

  const save = async (next: AgentPick | null) => {
    const before = pick;
    setPick(next);
    try {
      await trackSettingWrite(() =>
        SaveCommitMessageAgent({ adapterId: next?.adapterId ?? "", model: next?.model ?? "", effort: next?.effort ?? "" })
      );
    } catch (e) {
      setPick(before);
      toast.error(errorMessage(e, "Couldn't save the setting"));
    }
  };

  return (
    <AgentModelPicker
      look="field"
      align="end"
      side="bottom"
      agents={agents}
      value={pick}
      withDefault
      emptyLabel="Default agent"
      onClear={() => void save(null)}
      onChange={(next) => void save(next)}
    />
  );
}
