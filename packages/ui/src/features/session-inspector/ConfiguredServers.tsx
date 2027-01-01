import { useQueryWhen } from "@/queries/useQueryWhen";
import type { AgentToolItem } from "@/features/settings/ui/AgentToolRow";
import { deriveAgentToolsView } from "@/features/settings/ui/agentToolsModel";
import { ListAgentToolsIn } from "../../../wailsjs/go/main/App";

/** The servers in an agent's configuration, for one that can't say how they are doing. */
export function ConfiguredServers({ adapterId, projectPath }: { adapterId: string; projectPath: string }) {
  const { data } = useQueryWhen(["mcp-configured", adapterId, projectPath], {
    fetcher: async () => {
      const tools = ((await ListAgentToolsIn(adapterId, projectPath)) ?? []) as AgentToolItem[];
      return deriveAgentToolsView(tools, null, "").mcpRows.map((t) => ({
        id: `${t.scope ?? ""}:${t.id}`,
        name: t.name,
        from: t.managedBy || t.scope || "user",
      }));
    },
    enabled: adapterId !== "" && adapterId !== "plain",
    staleTime: 10_000,
    refetchOnSubscribe: "always",
  });
  const rows = (data as { id: string; name: string; from: string }[] | undefined) ?? [];
  if (rows.length === 0) return <p className="text-xs text-muted-foreground">No MCP servers set up for this agent.</p>;
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.id} className="flex min-h-7 items-center gap-2 text-xs">
          <span className="min-w-0 flex-1 truncate">{row.name}</span>
          <span className="shrink-0 text-meta text-muted-foreground">{row.from}</span>
        </li>
      ))}
    </ul>
  );
}
