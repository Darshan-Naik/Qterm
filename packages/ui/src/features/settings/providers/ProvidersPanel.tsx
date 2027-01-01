import { useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { AddProviderDialog } from "@/features/agent-accounts";
import { runAgentInstaller } from "@/features/agent-installs";
import type { AgentCLI } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { uiStore } from "@/store/ui";
import { SettingsGroup } from "../ui/SettingsGroup";
import { SettingsToolbar } from "../ui/SettingsToolbar";
import { MissingProviderRow } from "./MissingProviderRow";
import { ProviderCard } from "./ProviderCard";
import { isHere, PROVIDER_FILTERS, splitProviders, type ProviderFilter } from "./providerList";
import { useProviderActions } from "./useProviderActions";
import { useProviderCatalog } from "./useProviderCatalog";

/**
 * Every agent a computer has or could have: this one, or with a `machineId` that
 * machine, whose own app is asked and told.
 */
export function ProvidersPanel({ machineId = "", onOpenTools }: { machineId?: string; onOpenTools?: (id: string) => void }) {
  const { clis, installs, disabled, defaultId, updates, failed, refresh, rescan } = useProviderCatalog(machineId);
  const actions = useProviderActions(refresh, machineId);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ProviderFilter>("all");
  const [rescanning, setRescanning] = useState(false);
  // Open on every provider, or on one more account of this one.
  const [adding, setAdding] = useState<{ cli?: AgentCLI } | null>(null);

  const { here, missing } = useMemo(
    () => splitProviders(clis ?? [], { query, filter, disabled, defaultId }),
    [clis, query, filter, disabled, defaultId]
  );
  const enabledCount = useMemo(
    () => (clis ?? []).filter((c) => c.id !== "plain" && isHere(c) && !disabled[c.id]).length,
    [clis, disabled]
  );

  const look = async () => {
    setRescanning(true);
    try {
      await rescan();
    } finally {
      setRescanning(false);
    }
  };
  const install = async (id: string) => {
    // The terminal it runs in is in the workspace, behind Settings.
    if (await runAgentInstaller(id, undefined, machineId)) uiStore.set({ appMode: "workspace" });
  };

  return (
    <>
      <SettingsToolbar search={{ value: query, onChange: setQuery, placeholder: "Search providers" }}>
        <Segmented label="Show" value={filter} options={PROVIDER_FILTERS} onChange={setFilter} />
        <Button variant="outline" disabled={rescanning} onClick={() => void look()}>
          <RefreshCw className={cn("size-3.5", rescanning && "animate-spin")} />
          Rescan
        </Button>
        <Button disabled={!clis} onClick={() => setAdding({})}>
          <Plus className="size-3.5" />
          Add provider
        </Button>
      </SettingsToolbar>

      {here.length > 0 ? (
        <SettingsGroup title={machineId ? "Installed there" : "Detected"}>
          {here.map((cli) => (
            <ProviderCard
              key={cli.id}
              cli={cli}
              install={installs?.find((i) => i.adapterId === cli.id)}
              checked={!machineId || installs !== null}
              update={updates.find((u) => u.adapterId === cli.id)}
              enabled={!disabled[cli.id]}
              isDefault={cli.id === defaultId}
              canDisable={enabledCount > 1}
              actions={actions}
              machineId={machineId}
              onAddAccount={() => setAdding({ cli })}
              onOpenTools={onOpenTools ? () => onOpenTools(cli.id) : undefined}
            />
          ))}
        </SettingsGroup>
      ) : null}

      {missing.length > 0 ? (
        <SettingsGroup title="More agents">
          {missing.map((cli) => (
            <MissingProviderRow key={cli.id} cli={cli} onInstall={machineId ? () => install(cli.id) : undefined} />
          ))}
        </SettingsGroup>
      ) : null}

      {here.length + missing.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border/60 px-5 py-6 text-center text-xs text-muted-foreground">
          {failed ? "Could not list its agents." : clis ? "No matching providers." : "Looking for agents…"}
        </p>
      ) : null}

      <AnimatePresence>
        {adding ? (
          <AddProviderDialog
            clis={clis ?? []}
            machineId={machineId}
            startWith={adding.cli}
            isHere={isHere}
            onInstall={(cli) => void install(cli.id)}
            onClose={() => setAdding(null)}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
