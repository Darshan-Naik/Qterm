import { useCallback, useEffect, useState } from "react";
import { GetAgentInstructions } from "../../../../wailsjs/go/main/App";
import { ProviderPicker } from "@/components/agent/ProviderPicker";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { SettingsGroup } from "../ui/SettingsGroup";
import { InstructionBox } from "./InstructionBox";

export function InstructionsPage() {
  const [written, setWritten] = useState<Record<string, string | undefined>>({});
  const { adapters: agents, defaultAdapterId } = useInstalledAdapters();
  const [picked, setPicked] = useState<string>("");

  const refresh = useCallback(() => {
    void GetAgentInstructions()
      .then((next) => setWritten(next.byAgent ?? {}))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useSettingsChanged(refresh);

  const agent = agents.find((a) => a.id === picked) ?? agents.find((a) => a.id === defaultAdapterId);
  const agentId = agent?.id ?? "";

  return (
    <>
      <SettingsGroup title="For every agent">
        <InstructionBox
          adapterId=""
          label="Instructions for every agent"
          placeholder="e.g. Keep answers short. Never push without asking."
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
                written[a.id] ? <span className="text-meta text-muted-foreground">Written</span> : null
              }
            />
          }
        >
          <InstructionBox
            key={agentId}
            adapterId={agentId}
            label={`Instructions for ${agent?.name ?? agentId}`}
            placeholder="Anything only this agent needs to be told."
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
