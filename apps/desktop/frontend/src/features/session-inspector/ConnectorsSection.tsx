import { useState } from "react";
import { ChevronRight, RefreshCw } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { ChatMcpServer, McpServerStatus, McpStatusResult } from "./types";
import { ChatMcpReconnect, ChatMcpToggle } from "./api";
import { ConnectorTools } from "./ConnectorTools";
import { openMcpLog } from "./mcpLogTarget";
import { signInToMcpServer } from "./mcpSignIn";

const ROW_ACTION =
  "text-[11px] text-sidebar-foreground underline-offset-2 hover:underline disabled:opacity-50";

type Props = {
  /** The live chat, when the session is one. */
  sessionId: string | null;
  /** The session shown, chat or terminal: where its agent runs. */
  placeId: string;
  projectId: string;
  adapterId: string;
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
  placeId,
  projectId,
  adapterId,
  projectStatus,
  sessionServers,
  loading,
  onRefresh,
  onSessionRefresh,
}: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);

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

  const toggle = async (name: string, enabled: boolean) => {
    if (!sessionId) return;
    setBusy(name);
    setError("");
    try {
      const res = await ChatMcpToggle(sessionId, name, enabled);
      if (!res.ok) setError(res.error || "Couldn't change that.");
      if (!enabled && open === name) setOpen(null);
      onSessionRefresh();
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Couldn't change that."));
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
          // Only a server the running session reports can be switched or opened.
          const live = sessionId && s.live ? s.live : null;
          const liveName = live?.name || reconnectKey;
          const server = { sessionId: placeId, projectId, adapterId, server: reconnectKey, label };
          const down = !live?.disabled && (status === "failed" || status === "needs-auth" || status === "unknown");
          const canSignIn = Boolean(s.authCommand) && !live?.disabled && status === "needs-auth";
          const hasLogs = Boolean(projectStatus?.hasLogs || live?.hasLogs) && status !== "connected";
          const showTools = Boolean(live?.hasTools && status === "connected" && !live.disabled);
          return (
            <li
              key={`${s.kind}:${reconnectKey}`}
              className="rounded-md bg-sidebar-accent/35 px-2 py-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <button
                    type="button"
                    disabled={!showTools}
                    aria-expanded={open === liveName}
                    className="flex max-w-full items-center gap-0.5 text-left disabled:cursor-default"
                    onClick={() => setOpen((cur) => (cur === liveName ? null : liveName))}
                  >
                    {showTools ? (
                      <ChevronRight
                        className={cn("size-3 shrink-0 text-muted-foreground transition-transform", open === liveName && "rotate-90")}
                      />
                    ) : null}
                    <span className="truncate text-[12px] text-sidebar-foreground">{label}</span>
                  </button>
                  <div className="truncate text-[10.5px] text-muted-foreground">
                    {s.kind}
                    {s.target ? ` · ${s.target}` : ""}
                  </div>
                  <div className="text-[10.5px] text-muted-foreground">
                    {live?.disabled ? "Off for this session" : statusLabel(status)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {hasLogs ? (
                    <button type="button" className={ROW_ACTION} onClick={() => openMcpLog(server)}>
                      Logs
                    </button>
                  ) : null}
                  {canSignIn ? (
                    <button type="button" className={ROW_ACTION} onClick={() => void signInToMcpServer(server)}>
                      Sign in
                    </button>
                  ) : null}
                  {sessionId && down && !canSignIn ? (
                    <button
                      type="button"
                      disabled={busy === reconnectKey}
                      className={ROW_ACTION}
                      onClick={() => void reconnect(reconnectKey)}
                    >
                      {busy === reconnectKey ? "…" : "Reconnect"}
                    </button>
                  ) : null}
                  {live?.canToggle ? (
                    <Switch
                      checked={!live.disabled}
                      disabled={busy === liveName}
                      aria-label={live.disabled ? `Turn ${label} on for this session` : `Turn ${label} off for this session`}
                      className="h-4 w-7 [&>span]:size-3 [&>span]:data-[state=checked]:translate-x-3"
                      onCheckedChange={(on) => void toggle(liveName, on)}
                    />
                  ) : null}
                </div>
              </div>
              {sessionId && showTools && open === liveName ? (
                <div className="mt-1.5 border-t border-border/40 pt-1.5">
                  <ConnectorTools sessionId={sessionId} server={liveName} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
