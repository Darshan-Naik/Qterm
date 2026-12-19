import { useMemo } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { useAgentModelCatalog } from "./useAgentModelCatalog";

export type AgentChoices = { model: string; effort: string; permissionMode?: string };

type Props = {
  adapterId: string;
  value: AgentChoices;
  onChange: (next: AgentChoices) => void;
  /** Show the permission mode picker too. */
  withMode?: boolean;
  enabled?: boolean;
};

const fieldLabel = "text-[12px] font-medium text-muted-foreground";

/** Model, effort (and optionally mode) for an agent, picked before its chat starts. */
export function AgentChoiceFields({
  adapterId,
  value,
  onChange,
  withMode = false,
  enabled = true,
}: Props) {
  const { providers, modes } = useAgentModelCatalog(enabled);
  const models = useMemo(
    () => providers.find((p) => p.adapterId === adapterId)?.models ?? [],
    [providers, adapterId]
  );
  const efforts = useMemo(() => {
    const picked = models.find((m) => m.id === value.model);
    if (picked) return picked.efforts ?? [];
    const all = new Set<string>();
    for (const m of models) for (const e of m.efforts ?? []) all.add(e);
    return [...all];
  }, [models, value.model]);

  return (
    <div className={`grid gap-3 ${withMode ? "grid-cols-3" : "grid-cols-2"}`}>
      <label className="block space-y-1.5">
        <span className={fieldLabel}>Model</span>
        <NativeSelect
          value={value.model}
          onChange={(e) => onChange({ ...value, model: e.target.value, effort: "" })}
        >
          <option value="">Default</option>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label || m.id}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="block space-y-1.5">
        <span className={fieldLabel}>Effort</span>
        <NativeSelect
          value={value.effort}
          disabled={efforts.length === 0}
          onChange={(e) => onChange({ ...value, effort: e.target.value })}
        >
          <option value="">Default</option>
          {efforts.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </NativeSelect>
      </label>
      {withMode ? (
        <label className="block space-y-1.5">
          <span className={fieldLabel}>Mode</span>
          <NativeSelect
            value={value.permissionMode ?? ""}
            onChange={(e) => onChange({ ...value, permissionMode: e.target.value })}
          >
            <option value="">Session default</option>
            {modes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
    </div>
  );
}
