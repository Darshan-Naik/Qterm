import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { rescanAgents, useAgentCatalog } from "@/hooks/useAgentAdapters";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { cn } from "@/lib/utils";
import { saveNotifyPrefs, uiStore, useUI } from "@/store/ui";
import { DefaultAdapterID } from "../../../../wailsjs/go/main/App";
import { MissingProviderRow } from "../providers/MissingProviderRow";
import { ProviderCard } from "../providers/ProviderCard";
import { ProviderDefaults } from "../providers/ProviderDefaults";
import { isHere, splitProviders, type ProviderFilter } from "../providers/providerList";
import { ProviderSearch } from "../providers/ProviderSearch";
import { useProviderActions } from "../providers/useProviderActions";
import { AgentToolsPanel } from "../ui/AgentToolsPanel";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";

const NONE: Record<string, boolean> = {};

/** Settings › Providers: the agents here, their shared defaults, and the ones to add. */
export function AgentPage() {
  const notifyAgent = useUI((s) => s.notifyAgent);
  const { clis, disabled = NONE, installs } = useAgentCatalog();
  const [defaultId, setDefaultId] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ProviderFilter>("all");
  const [rescanning, setRescanning] = useState(false);
  const [toolsFor, setToolsFor] = useState<string | null>(null);

  const readDefault = useCallback(() => {
    void DefaultAdapterID()
      .then((id) => setDefaultId(id || ""))
      .catch(() => undefined);
  }, []);
  // The default falls to another agent when its own goes away.
  useEffect(readDefault, [readDefault, clis, disabled]);
  useSettingsChanged(readDefault);
  const actions = useProviderActions(readDefault);

  const { here, missing } = useMemo(
    () => splitProviders(clis ?? [], { query, filter, disabled, defaultId }),
    [clis, query, filter, disabled, defaultId]
  );
  const enabledCount = useMemo(
    () => (clis ?? []).filter((c) => c.id !== "plain" && isHere(c) && !disabled[c.id]).length,
    [clis, disabled]
  );

  const rescan = async () => {
    setRescanning(true);
    try {
      await rescanAgents();
    } finally {
      setRescanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="mb-0 flex items-start justify-between gap-4">
        <PageTitle>Providers</PageTitle>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1.5 text-xs text-muted-foreground"
          disabled={rescanning}
          onClick={() => void rescan()}
        >
          <RefreshCw className={cn("size-3.5", rescanning && "animate-spin")} />
          Rescan
        </Button>
      </div>

      <ProviderDefaults />

      <ProviderSearch query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} />

      {here.length > 0 ? (
        <div>
          <SectionLabel>Detected</SectionLabel>
          <SettingCard>
            {here.map((cli) => (
              <ProviderCard
                key={cli.id}
                cli={cli}
                install={installs?.find((i) => i.adapterId === cli.id)}
                enabled={!disabled[cli.id]}
                isDefault={cli.id === defaultId}
                canDisable={enabledCount > 1}
                actions={actions}
                onOpenTools={() => setToolsFor(cli.id)}
              />
            ))}
          </SettingCard>
        </div>
      ) : null}

      {missing.length > 0 ? (
        <div>
          <SectionLabel>More agents</SectionLabel>
          <SettingCard>
            {missing.map((cli) => (
              <MissingProviderRow key={cli.id} cli={cli} />
            ))}
          </SettingCard>
        </div>
      ) : null}

      {here.length + missing.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border/60 px-4 py-6 text-center text-sm text-muted-foreground">
          {clis ? "No agents match." : "Looking for agents…"}
        </p>
      ) : null}

      <div>
        <SectionLabel>Notifications</SectionLabel>
        <SettingCard>
          <SettingRow
            title="Agent status alerts"
            description="Notify when an agent finishes or needs input in the background."
            control={
              <Switch
                checked={notifyAgent}
                onCheckedChange={(on) => {
                  const s = uiStore.get();
                  void saveNotifyPrefs(on, s.notifyCommand, s.notifyCommandMinSec);
                }}
              />
            }
          />
        </SettingCard>
      </div>

      {toolsFor ? (
        <AgentToolsPanel cliID={toolsFor} open onPick={setToolsFor} onOpenChange={(open) => !open && setToolsFor(null)} />
      ) : null}
    </div>
  );
}
