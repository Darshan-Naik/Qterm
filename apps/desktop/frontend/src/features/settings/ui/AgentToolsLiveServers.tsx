import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChatMcpServer, McpServerStatus } from "@/features/mcp/types";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";

export type LiveServer = McpServerStatus & { live?: ChatMcpServer };

type AgentToolsLiveServersProps = {
  servers: LiveServer[];
  checkedAt?: number;
  error?: string;
  loading: boolean;
  /** The server being reconnected, by name. */
  reconnecting: string | null;
  onCheck: () => void;
  /** Set when a chat with this agent is in front, to reconnect in. */
  onReconnect?: (name: string) => void;
};

const LOOKS: Record<string, { label: string; dot: string; text: string }> = {
  connected: { label: "Connected", dot: "bg-status-success", text: "text-status-success" },
  "needs-auth": { label: "Needs sign-in", dot: "bg-status-waiting", text: "text-status-waiting" },
  failed: { label: "Failed", dot: "bg-status-error", text: "text-status-error" },
};
const UNKNOWN = { label: "Unknown", dot: "bg-muted-foreground/50", text: "text-muted-foreground" };

/** How the agent's MCP servers are doing, as its CLI or the open chat reports it. */
export function AgentToolsLiveServers({
  servers,
  checkedAt,
  error,
  loading,
  reconnecting,
  onCheck,
  onReconnect,
}: AgentToolsLiveServersProps) {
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
        <div className="divide-y divide-border/40 overflow-hidden rounded-lg border border-border/60 bg-card/40">
          {servers.map((server) => {
            const status = server.live?.status || server.status;
            const look = LOOKS[status] ?? UNKNOWN;
            const name = server.agentName || server.name;
            const detail = server.live?.detail || server.detail || server.target;
            return (
              <div key={`${server.kind}:${name}`} className="flex items-start justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", look.dot)} />
                    <span className="truncate text-sm font-medium">{server.live?.label || server.name}</span>
                    {server.plugin ? (
                      <span className="rounded bg-secondary/60 px-1.5 py-0.5 text-micro text-muted-foreground">
                        {server.plugin}
                      </span>
                    ) : null}
                  </div>
                  {detail ? (
                    <p className="mt-0.5 truncate font-mono text-meta text-muted-foreground">{detail}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={cn("text-meta", look.text)}>{look.label}</span>
                  {onReconnect && status !== "connected" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={reconnecting === name}
                      onClick={() => onReconnect(name)}
                    >
                      {reconnecting === name ? "Reconnecting…" : "Reconnect"}
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
