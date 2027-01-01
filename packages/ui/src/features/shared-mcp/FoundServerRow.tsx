import { useState } from "react";
import { Copy, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { shareServer } from "./manageServers";
import { foundLine } from "./serverLines";
import type { FoundServer } from "./sharedServers";

/** A server in the agents' own settings, and sharing it with all of them. */
export function FoundServerRow({ server, machineId, disabled }: { server: FoundServer; machineId: string; disabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const share = async (keep: boolean) => {
    setBusy(true);
    await shareServer(machineId, server, keep);
    setBusy(false);
  };
  const off = busy || disabled;

  return (
    <div className="flex min-h-14 items-center gap-3 px-5 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="max-w-[60%] shrink-0 truncate text-sm font-medium" data-truncate-title={server.name}>
            {server.name}
          </span>
          <span className="min-w-0 truncate font-mono text-meta text-muted-foreground" data-truncate-title={server.target}>
            {server.target}
          </span>
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground" data-truncate-title={foundLine(server)}>
          {foundLine(server)}
        </p>
      </div>
      {server.shared ? (
        <span className="shrink-0 text-xs text-muted-foreground">Already shared</span>
      ) : server.canMove && !server.project ? (
        <div className="flex shrink-0 items-center gap-1">
          <Button size="sm" variant="outline" disabled={off} onClick={() => void share(false)}>
            {busy ? "Moving…" : "Move to Qterm"}
          </Button>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <IconButton size="md" label={`${server.name} options`} className="[&_svg]:size-3.5" disabled={off}>
                <MoreHorizontal />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[11rem]">
              <DropdownMenuItem onSelect={() => void share(true)}>
                <Copy className="size-3.5 opacity-70" />
                Copy to Qterm
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}
    </div>
  );
}
