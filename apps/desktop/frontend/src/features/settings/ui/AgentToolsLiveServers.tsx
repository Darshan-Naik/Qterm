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
    <div className="border-t border-border/50 px-5 py-4">
      <div className="mb-2.5 flex items-center gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Live status</span>
        {checkedAt && !loading ? (
          <span className="text-[11px] text-muted-foreground/75">{formatTime(checkedAt)}</span>
        ) : null}
        <button
          type="button"
          className="ml-auto inline-flex cursor-pointer items-center gap-1 text-[11.5px] text-muted-foreground hover:text-foreground disabled:opacity-50"
          disabled={loading}
          onClick={onCheck}
        >
          <RefreshCw className={cn("size-3", loading && "animate-spin")} />
          {loading ? "Checking…" : "Check again"}
        </button>
      </div>

      {error ? (
        <p className="mb-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11.5px] text-destructive">
          {error}
        </p>
      ) : null}

      {servers.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">
          {loading ? "Checking servers…" : "No servers running."}
        </p>
      ) : (
        <div className="divide-y divide-border/40 overflow-hidden rounded-lg border border-border/50">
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
                    <span className="truncate text-[12.5px] font-medium">{server.live?.label || server.name}</span>
                    {server.plugin ? (
                      <span className="rounded bg-secondary/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {server.plugin}
                      </span>
                    ) : null}
                  </div>
                  {detail ? (
                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{detail}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={cn("text-[11px]", look.text)}>{look.label}</span>
                  {onReconnect && status !== "connected" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px]"
                      disabled={reconnecting === name}
                      onClick={() => onReconnect(name)}
                    >
                      {reconnecting === name ? "…" : "Reconnect"}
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
