import { useState } from "react";
import { RefreshCw } from "lucide-react";
import type { ChatMcpServer, McpServerStatus, McpStatusResult } from "./types";
import { ChatMcpReconnect } from "./api";

type Props = {
  sessionId: string | null;
  projectStatus: McpStatusResult | null;
  sessionServers: ChatMcpServer[] | null;
  loading?: boolean;
  onRefresh: () => void;
  onSessionRefresh: () => void;
};

function statusLabel(status: string): string {
  switch (status) {
    case "connected":
      return "Connected";
    case "needs-auth":
      return "Needs sign-in";
    case "failed":
      return "Failed";
    default:
      return "Unknown";
  }
}

export function ConnectorsSection({
  sessionId,
  projectStatus,
  sessionServers,
  loading,
  onRefresh,
  onSessionRefresh,
}: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const byName = new Map<string, ChatMcpServer>();
  for (const s of sessionServers || []) byName.set(s.name, s);

  const projectServers = projectStatus?.servers || [];
  const merged: Array<McpServerStatus & { live?: ChatMcpServer }> = projectServers.map((s) => ({
    ...s,
    live: byName.get(s.name) || byName.get(s.agentName || ""),
  }));

  // Session-only servers not in the project probe.
  for (const s of sessionServers || []) {
    if (merged.some((m) => m.name === s.name || m.agentName === s.name)) continue;
    merged.push({
      name: s.name,
      kind: "server",
      target: "",
      status: s.status,
      detail: s.detail,
      live: s,
    });
  }

  const reconnect = async (name: string) => {
    if (!sessionId) return;
    setBusy(name);
    setError("");
    try {
      const res = await ChatMcpReconnect(sessionId, name);
      if (!res.ok) setError(res.error || "Could not reconnect.");
      onSessionRefresh();
      onRefresh();
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Could not reconnect."));
    } finally {
      setBusy(null);
    }
  };

  if (loading && !projectStatus && (!sessionServers || sessionServers.length === 0)) {
    return <p className="text-[12px] text-muted-foreground">Checking connectors…</p>;
  }

  if (!projectStatus?.supported && (!sessionServers || sessionServers.length === 0)) {
    return (
      <div className="space-y-2">
        <p className="text-[12px] text-muted-foreground">
          This agent does not report live connector status yet. Configure MCP servers in Settings.
        </p>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-[12px] text-sidebar-foreground underline-offset-2 hover:underline"
          onClick={onRefresh}
        >
          <RefreshCw className="size-3" /> Check again
        </button>
      </div>
    );
  }

  const connected = merged.filter((s) => (s.live?.status || s.status) === "connected").length;
  const needs = merged.filter((s) => (s.live?.status || s.status) === "needs-auth" || (s.live?.status || s.status) === "failed").length;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          {loading
            ? "Checking…"
            : needs
              ? `${needs} to reconnect · ${connected} connected`
              : `${connected || merged.length} configured`}
        </p>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-sidebar-foreground"
          onClick={() => {
            onRefresh();
            onSessionRefresh();
          }}
        >
          <RefreshCw className="size-3" /> Refresh
        </button>
      </div>
      {error ? <p className="text-[11px] text-destructive">{error}</p> : null}
      {projectStatus?.error ? (
        <p className="text-[11px] text-muted-foreground">{projectStatus.error}</p>
      ) : null}
      <ul className="space-y-1.5">
        {merged.map((s) => {
          const status = s.live?.status || s.status;
          const label = s.live?.label || s.name;
          const reconnectKey = s.agentName || s.name;
          return (
            <li
              key={`${s.kind}:${reconnectKey}`}
              className="rounded-md bg-sidebar-accent/35 px-2 py-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[12px] text-sidebar-foreground">{label}</div>
                  <div className="truncate text-[10.5px] text-muted-foreground">
                    {s.kind}
                    {s.target ? ` · ${s.target}` : ""}
                  </div>
                  <div className="text-[10.5px] text-muted-foreground">{statusLabel(status)}</div>
                </div>
                {sessionId && (status === "failed" || status === "needs-auth" || status === "unknown") ? (
                  <button
                    type="button"
                    disabled={busy === reconnectKey}
                    className="shrink-0 text-[11px] text-sidebar-foreground underline-offset-2 hover:underline disabled:opacity-50"
                    onClick={() => void reconnect(reconnectKey)}
                  >
                    {busy === reconnectKey ? "…" : "Reconnect"}
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
