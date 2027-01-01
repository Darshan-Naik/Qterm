import { useState } from "react";
import { Ellipsis } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { machineStatusLine, machineTone, type Machine } from "@/lib/machineNames";
import { prompt } from "@/lib/prompt";
import { MachineConnect, MachineDisconnect, MachineRemove, MachineRename, MachineUpdate } from "../../../wailsjs/go/main/App";
import { MachineAgentList } from "./MachineAgentList";
import { openMachineFolder } from "./machineDialogs";
import { MachineDot } from "./MachineDot";
import { MachineSignIn } from "./MachineSignIn";

const attempt = (work: Promise<unknown>, failed: string) => void work.catch((e) => toast.error(errorMessage(e, failed)));

async function rename(m: Machine) {
  const name = await prompt({ title: "Rename machine", defaultValue: m.name, confirmLabel: "Rename" });
  if (name?.trim()) attempt(MachineRename(m.id, name.trim()), "Could not rename the machine");
}

async function update(m: Machine) {
  const ok = await confirm({
    title: `Update ${m.name} now?`,
    description: "Agents at work there are stopped, and its terminals start over. It updates by itself once they are done.",
    confirmLabel: "Update now",
    destructive: true,
  });
  if (ok) attempt(MachineUpdate(m.id), "Could not update the machine");
}

async function remove(m: Machine, uninstall: boolean) {
  const ok = await confirm({
    title: uninstall ? `Remove Qterm from ${m.name}?` : `Remove ${m.name}?`,
    description: uninstall
      ? "Its sessions are ended and Qterm's program is deleted from it. Your project folders are kept."
      : "It leaves your sidebar. Its sessions keep running, and are there if you add it again.",
    confirmLabel: uninstall ? "End sessions and remove" : "Remove",
    destructive: true,
  });
  if (ok) attempt(MachineRemove(m.id, uninstall), "Could not remove the machine");
}

/** One machine in Settings: how the app stands with it, its agents, and what can be done. */
export function MachineCard({ machine: m }: { machine: Machine }) {
  const [agentsOpen, setAgentsOpen] = useState(false);
  const connected = m.status === "connected";
  return (
    <div className="px-5 py-3.5">
      <div className="flex items-center gap-3">
        <MachineDot status={m.status} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{m.name}</div>
          <div className="mt-0.5 select-text text-xs leading-relaxed text-muted-foreground">
            {m.address} · {machineStatusLine(m)}
          </div>
        </div>
        {connected ? (
          <>
            <Button size="sm" variant="ghost" aria-expanded={agentsOpen} onClick={() => setAgentsOpen((v) => !v)}>
              Agents
            </Button>
            <Button size="sm" variant="outline" onClick={() => openMachineFolder(m.id)}>
              Add project
            </Button>
          </>
        ) : machineTone(m.status) !== "busy" && m.signIn !== "password" ? (
          <Button size="sm" variant="outline" onClick={() => attempt(MachineConnect(m.id), "Could not connect")}>
            Connect
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton size="md" label={`More for ${m.name}`}>
              <Ellipsis />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => void rename(m)}>Rename</DropdownMenuItem>
            {m.updateWaiting ? <DropdownMenuItem onSelect={() => void update(m)}>Update now</DropdownMenuItem> : null}
            {m.status !== "off" ? (
              <DropdownMenuItem onSelect={() => attempt(MachineDisconnect(m.id), "Could not disconnect")}>Disconnect</DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem tone="danger" onSelect={() => void remove(m, false)}>
              Remove from sidebar
            </DropdownMenuItem>
            {connected && !m.app ? (
              <DropdownMenuItem tone="danger" onSelect={() => void remove(m, true)}>
                Remove and uninstall
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {m.signIn ? <MachineSignIn machine={m} /> : null}
      {connected && agentsOpen ? <MachineAgentList machineId={m.id} /> : null}
    </div>
  );
}
