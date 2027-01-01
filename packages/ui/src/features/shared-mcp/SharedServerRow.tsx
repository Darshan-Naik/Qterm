import { useEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";
import { ServerDot } from "./ServerDot";
import { ServerStatusText } from "./ServerStatusText";
import { agentsLine, serverTarget } from "./serverLines";
import type { ServerAgent, SharedServer } from "./sharedServers";
import { cameBackFrom, showSharedServer } from "./shownServer";

/** One shared server in the list: how it is doing, who has it, and the way to its page. */
export function SharedServerRow({ server, agents, machineId }: { server: SharedServer; agents: readonly ServerAgent[]; machineId: string }) {
  const row = useRef<HTMLButtonElement>(null);
  // Back from its page, the list is where it was left.
  useEffect(() => {
    if (cameBackFrom(machineId, server.id)) row.current?.focus();
  }, [machineId, server.id]);

  return (
    <button
      ref={row}
      type="button"
      className="group/server flex w-full cursor-pointer items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-hover focus-ring-inset"
      onClick={() => showSharedServer({ machineId, id: server.id })}
    >
      <ServerDot server={server} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium" data-truncate-title={server.name}>
          {server.name}
        </span>
        <span className="mt-0.5 block truncate font-mono text-meta text-muted-foreground" data-truncate-title={serverTarget(server)}>
          {serverTarget(server)}
        </span>
        {server.status === "failed" && server.detail ? (
          <span className="mt-0.5 block truncate text-xs text-status-error" data-truncate-title={server.detail}>
            {server.detail}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-right text-xs">
        <ServerStatusText server={server} className="block" />
        <span className="mt-0.5 block text-muted-foreground">{agentsLine(server.offFor, agents)}</span>
      </span>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-(--motion-quick) group-hover/server:translate-x-0.5" />
    </button>
  );
}
