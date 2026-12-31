import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { rescanAgents, useAgentCatalog } from "@/hooks/useAgentAdapters";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { cn } from "@/lib/utils";
import { DefaultAdapterID } from "../../../../wailsjs/go/main/App";
import { MissingProviderRow } from "../providers/MissingProviderRow";
import { ProviderCard } from "../providers/ProviderCard";
import { ProviderDefaults } from "../providers/ProviderDefaults";
import { isHere, PROVIDER_FILTERS, splitProviders, type ProviderFilter } from "../providers/providerList";
import { useProviderActions } from "../providers/useProviderActions";
import { askedTools, forgetAskedTools } from "../openAgentTools";
import type { AgentToolsTab } from "../ui/agentToolsModel";
import { AgentToolsPanel } from "../ui/AgentToolsPanel";
import { SettingsToolbar } from "../ui/SettingsToolbar";
import { SettingsGroup } from "../ui/SettingsGroup";

const NONE: Record<string, boolean> = {};

/** Settings › Providers: the agents here, their shared defaults, and the ones to add. */
export function AgentPage() {
  const { clis, disabled = NONE, installs } = useAgentCatalog();
  const [defaultId, setDefaultId] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ProviderFilter>("all");
  const [rescanning, setRescanning] = useState(false);
  const [toolsFor, setToolsFor] = useState<string | null>(askedTools);
  const [tab, setTab] = useState<AgentToolsTab | null>(() => (askedTools() ? "mcp" : null));
  useEffect(forgetAskedTools, []);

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
    <>
      <ProviderDefaults />

      <SettingsToolbar search={{ value: query, onChange: setQuery, placeholder: "Search providers" }}>
        <Segmented label="Show" value={filter} options={PROVIDER_FILTERS} onChange={setFilter} />
        <Button variant="outline" disabled={rescanning} onClick={() => void rescan()}>
          <RefreshCw className={cn("size-3.5", rescanning && "animate-spin")} />
          Rescan
        </Button>
      </SettingsToolbar>

      {here.length > 0 ? (
        <SettingsGroup title="Detected">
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
          </SettingsGroup>
      ) : null}

      {missing.length > 0 ? (
        <SettingsGroup title="More agents">
            {missing.map((cli) => (
              <MissingProviderRow key={cli.id} cli={cli} />
            ))}
          </SettingsGroup>
      ) : null}

      {here.length + missing.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border/60 px-5 py-6 text-center text-xs text-muted-foreground">
          {clis ? "No matching providers." : "Looking for agents…"}
        </p>
      ) : null}

      <AnimatePresence>
        {toolsFor ? (
          <AgentToolsPanel
            cliID={toolsFor}
            open
            startTab={tab}
            onPick={setToolsFor}
            onOpenChange={(open) => {
              if (open) return;
              setToolsFor(null);
              setTab(null);
            }}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
