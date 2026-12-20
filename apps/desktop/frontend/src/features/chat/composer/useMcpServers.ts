import { useQuery } from "qortex-query-react";
import { ListAgentToolsIn } from "../../../../wailsjs/go/main/App";

export type ComposerMcpServer = { name: string; description: string };

const NO_SERVERS: ComposerMcpServer[] = [];

type ToolEntry = {
  name: string;
  kind: string;
  description?: string;
  enabled: boolean;
  mcpServers?: { name: string; description?: string }[];
};

/**
 * The MCP servers the agent has for this project (its own and its plugins'),
 * for `@mcp:` and `/mcp:` in the composer. Read only once `enabled`.
 */
export function useMcpServers(adapterId: string, projectPath: string, enabled: boolean): ComposerMcpServer[] {
  const { data } = useQuery<ComposerMcpServer[]>(["composer-mcp", adapterId, projectPath] as const, {
    fetcher: async () => {
      const tools = ((await ListAgentToolsIn(adapterId, projectPath)) ?? []) as ToolEntry[];
      const seen = new Set<string>();
      const out: ComposerMcpServer[] = [];
      const add = (name: string, description = "") => {
        if (!name || seen.has(name)) return;
        seen.add(name);
        out.push({ name, description });
      };
      for (const tool of tools) {
        if (!tool.enabled) continue;
        if (tool.kind === "mcp") add(tool.name, tool.description);
        for (const part of tool.mcpServers ?? []) add(part.name, part.description);
      }
      return out;
    },
    enabled: enabled && !!adapterId,
    staleTime: 60_000,
    persist: false,
  });
  return data ?? NO_SERVERS;
}
