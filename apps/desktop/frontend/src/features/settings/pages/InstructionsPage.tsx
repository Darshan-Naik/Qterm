import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  DefaultAdapterID,
  GetAgentInstructions,
  SaveAgentInstructions,
} from "../../../../wailsjs/go/main/App";
import { ProviderPicker } from "@/features/provider-picker";
import { useActiveAgentAdapters } from "@/hooks/useActiveAgentAdapters";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";

type Instructions = { shared?: string; byAgent?: Record<string, string> };

const TEXTAREA =
  "block min-h-28 w-full resize-y border-0 bg-transparent px-4 py-3.5 text-[13px] leading-relaxed placeholder:text-muted-foreground/70 focus-visible:outline-none";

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
  const clis = useActiveAgentAdapters();
  const [picked, setPicked] = useState<string>("");
  const [defaultAdapterId, setDefaultAdapterId] = useState("");

  const refresh = useCallback(() => {
    void GetAgentInstructions()
      .then((next) => setSpec((next as Instructions) || {}))
      .catch(() => {});
    void DefaultAdapterID()
      .then((id) => setDefaultAdapterId(id || ""))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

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
      toast.error(String((e as { message?: string })?.message || e || "Could not save instructions"));
    }
  };

  const agentId = clis.some((c) => c.id === picked)
    ? picked
    : (clis.find((c) => c.id === defaultAdapterId) ?? clis[0])?.id || "";
  const activeCli = clis.find((c) => c.id === agentId);

  return (
    <div>
      <PageTitle>Instructions</PageTitle>
      <p className="mb-6 text-[13px] leading-snug text-muted-foreground">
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
              providers={clis}
              value={agentId}
              onChange={setPicked}
              defaultProviderId={defaultAdapterId}
              align="end"
              size="sm"
            />
          </div>
          <SettingCard>
            <InstructionBox
              key={agentId}
              label={`Instructions for ${activeCli?.name || agentId}`}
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
        </div>
      ) : null}
    </div>
  );
}
