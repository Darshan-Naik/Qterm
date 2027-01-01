import { useState } from "react";
import { AnimatePresence } from "motion/react";
import { Plug, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { AddServerDialog } from "./AddServerDialog";
import { FoundServers } from "./FoundServers";
import { invalidateSharedServers, type SharedServers } from "./useSharedServers";
import { refreshServers } from "./manageServers";
import { SharedMcpToolbar } from "./SharedMcpToolbar";
import { SharedServerRow } from "./SharedServerRow";
import { useCheckUnknown } from "./useCheckUnknown";

/**
 * The servers a computer's agents share, and the ones in their own settings. On
 * a machine's page it is one part of several, so its button goes in its heading.
 */
export function SharedMcpPanel({ machineId = "", data }: { machineId?: string; data: SharedServers }) {
  const { servers, agents, found, failed } = data;
  const [adding, setAdding] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  useCheckUnknown(machineId, servers);

  if (!servers) {
    // A machine with an older Qterm has none of this, and isn't asked to.
    if (machineId) return null;
    if (!failed) return <DelayedLoading label="Looking for servers…" />;
    return (
      <EmptyState
        look="compact"
        icon={Plug}
        title="Couldn't read your servers"
        actions={[{ id: "again", label: "Try again", onClick: () => invalidateSharedServers("") }]}
      />
    );
  }

  const add = () => setAdding(true);
  const refresh = async () => {
    setRefreshing(true);
    await refreshServers(machineId, servers);
    setRefreshing(false);
  };
  const none = servers.length === 0;

  return (
    <>
      {machineId ? null : <SharedMcpToolbar refreshing={refreshing} onRefresh={() => void refresh()} onAdd={none ? undefined : add} />}

      {none && !machineId ? (
        <EmptyState
          look="compact"
          icon={Plug}
          title="No shared servers yet"
          description="A server gives agents more tools, like your issues, docs or database. Add it here once and every agent can use it."
          actions={[{ id: "add", label: "Add server", icon: Plus, onClick: add, primary: true }]}
        />
      ) : (
        <SettingsGroup
          title={machineId ? "MCP servers" : "Yours"}
          action={
            machineId ? (
              <Button size="sm" variant="outline" onClick={add}>
                <Plus />
                Add server
              </Button>
            ) : undefined
          }
        >
          {none ? (
            <p className="px-5 py-3.5 text-xs text-muted-foreground">No shared servers. One added here is for every agent on this machine.</p>
          ) : (
            servers.map((s) => <SharedServerRow key={s.id} server={s} agents={agents} machineId={machineId} />)
          )}
        </SettingsGroup>
      )}

      <FoundServers found={found} machineId={machineId} />

      <AnimatePresence>
        {adding ? <AddServerDialog machineId={machineId} servers={servers} onClose={() => setAdding(false)} /> : null}
      </AnimatePresence>
    </>
  );
}
