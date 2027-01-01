import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { machineStatusLine, machineTone, type Machine } from "@/lib/machineNames";
import { connectMachine } from "./manageMachine";
import { openMachineFolder } from "./machineDialogs";
import { MachineDot } from "./MachineDot";
import { MachineSignIn } from "./MachineSignIn";
import { showMachine } from "./shownMachine";

/** One machine in the list: how the app stands with it, and the way to its page. */
export function MachineCard({ machine: m }: { machine: Machine }) {
  return (
    <div className="px-5 py-3.5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="group/machine -mx-2 -my-1 flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-2 py-1 text-left focus-ring"
          onClick={() => showMachine(m.id)}
        >
          <MachineDot status={m.status} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1 text-sm font-medium">
              <span className="truncate">{m.name}</span>
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-(--motion-quick) group-hover/machine:translate-x-0.5" />
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
              {m.address} · {machineStatusLine(m)}
            </span>
          </span>
        </button>
        {m.status === "connected" ? (
          <Button size="sm" variant="outline" onClick={() => openMachineFolder(m.id)}>
            Add project
          </Button>
        ) : machineTone(m.status) !== "busy" && m.signIn !== "password" ? (
          <Button size="sm" variant="outline" onClick={() => connectMachine(m)}>
            Connect
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={() => showMachine(m.id)}>
          Settings
        </Button>
      </div>
      {m.signIn ? <MachineSignIn machine={m} /> : null}
    </div>
  );
}
