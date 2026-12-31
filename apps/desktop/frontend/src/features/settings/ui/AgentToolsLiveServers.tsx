import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { serverKey, type LiveServer } from "@/features/mcp/liveServers";
import { McpServerRow } from "@/features/mcp/McpServerRow";
import type { ServerActions } from "@/features/mcp/useServerActions";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";

type AgentToolsLiveServersProps = {
  servers: LiveServer[];
  checkedAt?: number;
  error?: string;
  loading: boolean;
  actionsFor: (server: LiveServer) => ServerActions;
  onCheck: () => void;
};

/** How the agent's MCP servers are doing, as its CLI or the open chat reports it. */
export function AgentToolsLiveServers({
  servers,
  checkedAt,
  error,
  loading,
  actionsFor,
  onCheck,
}: AgentToolsLiveServersProps) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="border-t border-border/60 px-5 py-4">
      <div className="mb-2.5 flex items-center gap-2">
        <span className="text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">Live status</span>
        {checkedAt && !loading ? (
          <span className="text-meta text-muted-foreground">{formatTime(checkedAt)}</span>
        ) : null}
        <button
          type="button"
          className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring disabled:opacity-50"
          disabled={loading}
          onClick={onCheck}
        >
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          {loading ? "Checking…" : "Check again"}
        </button>
      </div>

      {error ? (
        <p className="mb-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {servers.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {loading ? "Checking servers…" : "No servers running."}
        </p>
      ) : (
        <ul className="divide-y divide-border/40 rounded-lg border border-border/60 bg-card/40">
          {servers.map((server) => {
            const key = serverKey(server);
            return (
              <McpServerRow
                key={key}
                className="px-3 py-1"
                server={server}
                actions={actionsFor(server)}
                open={open === key}
                onOpen={() => setOpen(open === key ? null : key)}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}
