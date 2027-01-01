const SERVERS = [
  { name: "linear", target: "https://mcp.linear.app/mcp", status: "Connected", dot: "bg-ok", ink: "text-muted-foreground" },
  { name: "sentry", target: "https://mcp.sentry.dev/mcp", status: "Needs sign-in", dot: "bg-warn", ink: "text-warn" },
  { name: "postgres", target: "npx -y @modelcontextprotocol/server-postgres", status: "Connected", dot: "bg-ok", ink: "text-muted-foreground" },
] as const;

/** Settings, MCP servers: each one added once, with who has it. */
export function MockSharedServers() {
  return (
    <div aria-hidden="true" className="divide-y divide-white/6 overflow-hidden rounded-xl border border-white/10 bg-background">
      {SERVERS.map((server) => (
        <div key={server.name} className="flex items-center gap-3 px-4 py-3">
          <span className={`size-1.5 shrink-0 rounded-full ${server.dot}`} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-foreground">{server.name}</span>
            <span className="block truncate font-mono text-[10.5px] text-muted-foreground">{server.target}</span>
          </span>
          <span className="shrink-0 text-right text-[11px]">
            <span className={`block ${server.ink}`}>{server.status}</span>
            <span className="block text-muted-foreground">All agents</span>
          </span>
        </div>
      ))}
    </div>
  );
}
