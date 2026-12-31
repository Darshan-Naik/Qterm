import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  GetAgentInstructions,
  SaveAgentInstructions,
} from "../../../../wailsjs/go/main/App";
import { ProviderPicker } from "@/components/agent/ProviderPicker";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { errorMessage } from "@/lib/errorMessage";
import { trackSettingWrite } from "@/lib/settingsLive";
import { SettingsGroup } from "../ui/SettingsGroup";
import { InstructionBox } from "./InstructionBox";

type Instructions = { shared?: string; byAgent?: Record<string, string> };

export function InstructionsPage() {
  const [spec, setSpec] = useState<Instructions>({});
  const { adapters: agents, defaultAdapterId } = useInstalledAdapters();
  const [picked, setPicked] = useState<string>("");

  const refresh = useCallback(() => {
    void GetAgentInstructions()
      .then((next) => setSpec((next as Instructions) || {}))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useSettingsChanged(refresh);

  const save = async (patch: Instructions) => {
    const next: Instructions = {
      shared: patch.shared !== undefined ? patch.shared : spec.shared,
      byAgent: patch.byAgent !== undefined ? patch.byAgent : spec.byAgent,
    };
    const byAgent = { ...(next.byAgent || {}) };
    for (const [id, text] of Object.entries(byAgent)) {
      if (!String(text || "").trim()) delete byAgent[id];
    }
    const payload = {
      shared: String(next.shared || "").trim(),
      byAgent,
    };
    try {
      await trackSettingWrite(() => SaveAgentInstructions(payload));
      setSpec(payload);
      toast.success("Instructions saved");
    } catch (e) {
      toast.error(errorMessage(e, "Could not save instructions"));
    }
  };

  const agent = agents.find((a) => a.id === picked) ?? agents.find((a) => a.id === defaultAdapterId);
  const agentId = agent?.id ?? "";

  return (
    <>
      <SettingsGroup title="For every agent">
        <InstructionBox
          label="Instructions for every agent"
          value={spec.shared || ""}
          placeholder="e.g. Keep answers short. Never push without asking."
          onSave={(text) => void save({ shared: text })}
        />
      </SettingsGroup>

      {agentId ? (
        <SettingsGroup
          title="For one agent"
          action={
            <ProviderPicker
              align="end"
              providers={agents}
              value={agentId}
              defaultId={defaultAdapterId}
              onChange={setPicked}
              renderExtra={(a) =>
                spec.byAgent?.[a.id] ? <span className="text-meta text-muted-foreground">Written</span> : null
              }
            />
          }
        >
          <InstructionBox
            key={agentId}
            label={`Instructions for ${agent?.name ?? agentId}`}
            value={spec.byAgent?.[agentId] || ""}
            placeholder="Anything only this agent needs to be told."
            onSave={(text) => {
              const byAgent = { ...(spec.byAgent || {}) };
              if (text.trim()) byAgent[agentId] = text;
              else delete byAgent[agentId];
              void save({ byAgent });
            }}
          />
          {agent && !agent.terminalInstructions ? (
            <p className="px-5 py-2.5 text-xs text-muted-foreground">
              {agent.chat
                ? `${agent.name} takes instructions in chats, not in terminal sessions.`
                : `${agent.name} can’t take instructions from here.`}
            </p>
          ) : null}
        </SettingsGroup>
      ) : null}
    </>
  );
}
