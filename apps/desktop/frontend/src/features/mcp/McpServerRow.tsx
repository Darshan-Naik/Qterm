import { ChevronRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { Switch } from "@/components/ui/switch";
import { ConnectorTools } from "@/features/session-inspector/ConnectorTools";
import { CHEVRON_TURN } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { serverLabel, serverName, serverStatus, type LiveServer } from "./liveServers";
import type { ServerActions } from "./useServerActions";

const LOOKS: Record<string, { label: string; dot: string; text: string }> = {
  connected: { label: "Connected", dot: "bg-status-success", text: "text-muted-foreground" },
  "needs-auth": { label: "Needs sign-in", dot: "bg-status-waiting", text: "text-status-waiting" },
  failed: { label: "Failed", dot: "bg-status-error", text: "text-status-error" },
};
const UNKNOWN = { label: "Unknown", dot: "bg-muted-foreground/50", text: "text-muted-foreground" };
const OFF = { label: "Off", dot: "bg-muted-foreground/50", text: "text-muted-foreground" };

const ACTION =
  "shrink-0 rounded px-1.5 py-0.5 text-meta transition-colors hover:bg-hover focus-ring disabled:pointer-events-none disabled:opacity-50";

type Props = {
  server: LiveServer;
  actions: ServerActions;
  open: boolean;
  onOpen: () => void;
  className?: string;
};

/**
 * One tool server: how it stands, its name, and what it needs. Opened, where
 * it is, what went wrong, its log, and in a live chat its tools.
 */
export function McpServerRow({ server, actions, open, onOpen, className }: Props) {
  const status = serverStatus(server);
  const off = !!server.live?.disabled;
  const look = off ? OFF : (LOOKS[status] ?? UNKNOWN);
  const label = serverLabel(server);
  const detail = server.live?.detail || server.detail;
  const plugin = server.plugin && server.plugin !== server.name ? server.plugin : null;
  const { chatId, busy, onSignIn, onReconnect, onToggle, onLog } = actions;
  const tools = chatId && server.live?.hasTools && status === "connected" && !off ? server.live.name : null;

  return (
    <li className={className}>
      <div className="flex min-w-0 items-center gap-1">
        <button
          type="button"
          aria-expanded={open}
          onClick={onOpen}
          className="-ml-1 flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded px-1 text-left text-xs transition-colors hover:bg-hover focus-ring"
        >
          <span aria-hidden title={look.label} className={cn("size-1.5 shrink-0 rounded-full", look.dot)} />
          <span className={cn("min-w-0 truncate", off && "text-muted-foreground")}>{label}</span>
          {plugin ? <span className="min-w-0 truncate text-meta text-muted-foreground">{plugin}</span> : null}
          <ChevronRight
            aria-hidden
            className={cn("size-3 shrink-0 text-muted-foreground", CHEVRON_TURN, open && "rotate-90")}
          />
          {onSignIn || onReconnect || status === "connected" ? (
            <span className="sr-only">{look.label}</span>
          ) : (
            <span className={cn("ml-auto shrink-0 text-meta", look.text)}>{look.label}</span>
          )}
        </button>
        {onSignIn ? (
          <button type="button" disabled={busy} className={cn(ACTION, "text-status-waiting")} onClick={onSignIn}>
            Sign in
          </button>
        ) : null}
        {onReconnect ? (
          <button type="button" disabled={busy} className={cn(ACTION, "text-foreground/85")} onClick={onReconnect}>
            {busy ? "Reconnecting…" : "Reconnect"}
          </button>
        ) : null}
        {onToggle ? (
          <Switch
            checked={!off}
            disabled={busy}
            aria-label={off ? `Turn ${label} on for this session` : `Turn ${label} off for this session`}
            className="ml-1 h-4 w-7 [&>span]:size-3 [&>span]:data-[state=checked]:translate-x-3"
            onCheckedChange={onToggle}
          />
        ) : null}
      </div>
      <Reveal open={open} className="flex flex-col gap-1 pb-2 pl-3.5 text-meta text-muted-foreground">
        <span className="select-text break-all font-mono">{server.target || serverName(server)}</span>
        {detail ? <span className="select-text break-words">{detail}</span> : null}
        {onLog ? (
          <button type="button" className={cn(ACTION, "-ml-1.5 self-start text-foreground/85")} onClick={onLog}>
            Connection log
          </button>
        ) : null}
        {tools && chatId ? <ConnectorTools sessionId={chatId} server={tools} /> : null}
      </Reveal>
    </li>
  );
}
