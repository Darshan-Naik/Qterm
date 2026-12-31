import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  GetAgentInstructions,
  SaveAgentInstructions,
} from "../../../../wailsjs/go/main/App";
import { useUnsavedWork } from "@/hooks/useUnsavedWork";
import { ProviderPicker } from "@/components/agent/ProviderPicker";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { errorMessage } from "@/lib/errorMessage";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";

type Instructions = { shared?: string; byAgent?: Record<string, string> };

const TEXTAREA =
  "block min-h-28 w-full resize-y border-0 bg-transparent px-4 py-3.5 text-sm leading-relaxed placeholder:text-muted-foreground/70 focus-visible:outline-none";

function InstructionBox({
  label,
  value,
  placeholder,
  onSave,
}: {
  label: string;
  value: string;
  placeholder: string;
  onSave: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  useUnsavedWork(`instructions:${label}`, draft !== value);
  return (
    <textarea
      value={draft}
      aria-label={label}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== value) onSave(draft);
      }}
      className={TEXTAREA}
    />
  );
}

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
      await SaveAgentInstructions(payload);
      setSpec(payload);
      toast.success("Instructions saved");
    } catch (e) {
      toast.error(errorMessage(e, "Could not save instructions"));
    }
  };

  const agent = agents.find((a) => a.id === picked) ?? agents.find((a) => a.id === defaultAdapterId);
  const agentId = agent?.id ?? "";

  return (
    <div>
      <PageTitle>Instructions</PageTitle>
      <p className="mb-6 text-sm leading-snug text-muted-foreground">
        Standing notes added to every new agent session. Changes save automatically when you leave a field.
      </p>

      <SectionLabel>For every agent</SectionLabel>
      <SettingCard>
        <InstructionBox
          label="Instructions for every agent"
          value={spec.shared || ""}
          placeholder="e.g. Keep answers short. Never push without asking."
          onSave={(text) => void save({ shared: text })}
        />
      </SettingCard>

      {agentId ? (
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between gap-3">
            <SectionLabel>For one agent</SectionLabel>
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
          </div>
          <SettingCard>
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
          </SettingCard>
          {agent && !agent.terminalInstructions ? (
            <p className="mt-2 px-1 text-xs text-muted-foreground">
              {agent.chat
                ? `${agent.name} takes instructions in chats, not in terminal sessions.`
                : `${agent.name} can’t take instructions from here.`}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
