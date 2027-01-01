import type { McpScope, McpServerDraft, ServerConfig } from "@/features/mcp";
import type { AgentToolItem } from "./AgentToolRow";

export type ToolsCaps = {
  list: boolean;
  install: boolean;
  uninstall: boolean;
  enable: boolean;
  update?: boolean;
  browse?: boolean;
  kinds?: string[];
  installPlaceholder?: string;
  /** Where MCP servers can be added and edited; none when they aren't the app's to change. */
  mcpScopes?: McpScope[];
  /** The CLI has a command that reports how its servers are doing. */
  mcpStatus?: boolean;
};

export type AgentToolsTab = "plugins" | "skills" | "mcp" | "marketplace";

export type MarketplaceSection = {
  name: string;
  meta?: AgentToolItem;
  /** Its plugins: the installed ones, then what else it has. */
  items: AgentToolItem[];
};

export type AgentToolsView = {
  plugins: AgentToolItem[];
  skillRows: AgentToolItem[];
  mcpRows: AgentToolItem[];
  marketplaces: AgentToolItem[];
  marketplaceSections: MarketplaceSection[];
  catalogCount: number;
  hasPlugins: boolean;
  hasSkills: boolean;
  hasMCP: boolean;
  hasMarketplace: boolean;
};

export function normalizeServerConfig(raw: unknown): ServerConfig {
  const c = (raw || {}) as Record<string, unknown>;
  const type = String(c.type || c.Type || "stdio").toLowerCase();
  if (type === "http" || type === "sse") {
    return {
      type,
      url: String(c.url ?? c.URL ?? ""),
      headers: (c.headers ?? c.Headers ?? {}) as Record<string, string>,
    };
  }
  return {
    type: "stdio",
    command: String(c.command ?? c.Command ?? ""),
    args: (c.args ?? c.Args ?? []) as string[],
    env: (c.env ?? c.Env ?? {}) as Record<string, string>,
  };
}

export function matchesToolQuery(tool: AgentToolItem, q: string): boolean {
  if (!q) return true;
  const parts = [
    tool.name,
    tool.id,
    tool.description,
    tool.source,
    ...(tool.skills || []).flatMap((p) => [p.name, p.description]),
    ...(tool.agents || []).flatMap((p) => [p.name, p.description]),
    ...(tool.hooks || []).flatMap((p) => [p.name, p.description]),
    ...(tool.mcpServers || []).flatMap((p) => [p.name, p.description]),
  ];
  return parts
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(q);
}

/** Whether a listed server is in a configuration the app can write to. */
export function canChangeMcp(tool: AgentToolItem, caps: ToolsCaps | null): boolean {
  if (tool.system || tool.managedBy) return false;
  return !!caps?.mcpScopes?.includes((tool.scope || "user") as McpScope);
}

/** The server editor's draft for a server already set up, or null for one the app can't edit. */
export function editMcpDraft(tool: AgentToolItem, caps: ToolsCaps | null): McpServerDraft | null {
  if (!tool.mcp || !canChangeMcp(tool, caps)) return null;
  const scope = (tool.scope || "user") as McpScope;
  return {
    name: tool.name,
    scope,
    config: normalizeServerConfig(tool.mcp),
    previous: { name: tool.name, scope },
  };
}

/** The first tab that has something to show, for opening on. */
export function firstTab(view: Pick<AgentToolsView, "hasPlugins" | "hasSkills" | "hasMCP">): AgentToolsTab {
  if (view.hasPlugins) return "plugins";
  return view.hasSkills || !view.hasMCP ? "skills" : "mcp";
}

export function pluginLabel(plugin: AgentToolItem): string {
  return plugin.name || plugin.id.split("@")[0] || plugin.id;
}

const namesOf = (tool: AgentToolItem): string[] =>
  [tool.id, tool.name, tool.id.split("@")[0]].filter(Boolean).map((name) => name.toLowerCase());

/** Pure projection from raw backend tools + search query into tabbed sections. */
export function deriveAgentToolsView(
  tools: AgentToolItem[],
  caps: ToolsCaps | null,
  rawQuery: string,
): AgentToolsView {
  const q = rawQuery.trim().toLowerCase();
  const kinds = caps?.kinds || [];

  const plugins = tools.filter(
    (t) => (t.kind === "plugin" || t.kind === "extension") && !t.available && matchesToolQuery(t, q),
  );

  const isPlugin = (t: AgentToolItem) => t.kind === "plugin" || t.kind === "extension";
  const installed = tools.filter((t) => isPlugin(t) && !t.available);
  const installedNames = new Set(installed.flatMap(namesOf));

  const skillRows: AgentToolItem[] = [];
  for (const t of tools) {
    if (t.kind === "skill" && !t.available && matchesToolQuery(t, q)) {
      skillRows.push(t);
    }
  }
  for (const plugin of tools) {
    if ((plugin.kind !== "plugin" && plugin.kind !== "extension") || plugin.available) continue;
    for (const skill of plugin.skills || []) {
      const row: AgentToolItem = {
        id: `${plugin.id}::skill::${skill.name}`,
        name: skill.name,
        kind: "skill",
        description: skill.description,
        enabled: plugin.enabled,
        managedBy: pluginLabel(plugin),
        path: skill.path || plugin.path,
      };
      if (matchesToolQuery(row, q) || matchesToolQuery(plugin, q)) skillRows.push(row);
    }
  }

  const mcpRows: AgentToolItem[] = [];
  for (const t of tools) {
    if (t.kind === "mcp" && matchesToolQuery(t, q)) mcpRows.push(t);
  }
  for (const plugin of tools) {
    if ((plugin.kind !== "plugin" && plugin.kind !== "extension") || plugin.available) continue;
    for (const mcp of plugin.mcpServers || []) {
      const row: AgentToolItem = {
        id: `${plugin.id}::mcp::${mcp.name}`,
        name: mcp.name,
        kind: "mcp",
        description: mcp.description,
        enabled: plugin.enabled,
        managedBy: pluginLabel(plugin),
        system: !!plugin.system,
        path: plugin.path,
      };
      if (matchesToolQuery(row, q) || matchesToolQuery(plugin, q)) mcpRows.push(row);
    }
  }

  const marketplaces = tools.filter((t) => t.kind === "marketplace");
  const byMarketplace = new Map<string, AgentToolItem[]>(marketplaces.map((m) => [m.name, []]));
  const offers = tools.filter((t) => isPlugin(t) && t.available && !namesOf(t).some((name) => installedNames.has(name)));
  for (const t of offers) byMarketplace.set(t.source || "Other", []);
  // An installed one is listed where it came from, which its id says.
  for (const t of installed) {
    if (matchesToolQuery(t, q)) byMarketplace.get(t.id.slice(t.id.lastIndexOf("@") + 1))?.push(t);
  }
  for (const t of offers) if (matchesToolQuery(t, q)) byMarketplace.get(t.source || "Other")?.push(t);

  const marketplaceSections: MarketplaceSection[] = [...byMarketplace]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, items]) => ({ name, meta: marketplaces.find((m) => m.name === name), items }));

  const catalogCount = marketplaceSections.reduce((n, section) => n + section.items.length, 0);

  return {
    plugins,
    skillRows,
    mcpRows,
    marketplaces,
    marketplaceSections,
    catalogCount,
    hasPlugins: kinds.includes("plugin") || kinds.includes("extension") || plugins.length > 0,
    hasSkills: kinds.includes("skill") || skillRows.length > 0 || plugins.some((p) => (p.skills?.length || 0) > 0),
    hasMCP:
      kinds.includes("mcp") ||
      mcpRows.length > 0 ||
      plugins.some((p) => (p.mcpServers?.length || 0) > 0),
    hasMarketplace: kinds.includes("marketplace") || !!caps?.browse || marketplaces.length > 0,
  };
}
