import { SharedMcpPanel } from "./SharedMcpPanel";
import { SharedServerPage } from "./SharedServerPage";
import { useShownServer } from "./shownServer";
import { useSharedServers } from "./useSharedServers";

/** Settings › MCP servers. */
export function SharedMcpPage() {
  const data = useSharedServers();
  const shownId = useShownServer("");
  const shown = data.servers?.find((s) => s.id === shownId);
  if (!shown) return <SharedMcpPanel data={data} />;
  return (
    <SharedServerPage key={shown.id} server={shown} servers={data.servers ?? []} agents={data.agents} machineId="" backTo="MCP servers" />
  );
}
