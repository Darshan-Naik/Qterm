import { FolderPlus, RefreshCw, Settings } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { useMachine } from "@/lib/machines";
import { machineStatusLine, machineTone } from "@/lib/machineNames";
import { openSettings } from "@/store/ui";
import { MachineConnect } from "../../../wailsjs/go/main/App";
import { openMachineFolder } from "./machineDialogs";
import { MachineDot } from "./MachineDot";

const ACTION = "size-5 opacity-0 [&_svg]:size-3 group-hover/grp:opacity-100 group-focus-within/grp:opacity-100";

/** Over a machine's projects in the sidebar: its name, how the app stands with it, and what to do with it. */
export function MachineGroupHeader({ machineId, name }: { machineId: string; name: string }) {
  const machine = useMachine(machineId);
  const status = machine?.status ?? "off";
  const tone = machineTone(status);
  return (
    <>
      <MachineDot status={status} title={machine ? machineStatusLine(machine) : "Not connected"} />
      <span className="min-w-0 flex-1 truncate text-meta font-medium uppercase tracking-[0.08em] text-muted-foreground/70">
        {name}
      </span>
      {status === "connected" ? (
        <IconButton label={`Add project on ${name}`} className={ACTION} onClick={() => openMachineFolder(machineId)}>
          <FolderPlus />
        </IconButton>
      ) : tone !== "busy" ? (
        // Always in view: nothing of it can be worked with until this is done.
        <IconButton label={`Connect to ${name}`} className="size-5 [&_svg]:size-3" onClick={() => void MachineConnect(machineId)}>
          <RefreshCw />
        </IconButton>
      ) : null}
      <IconButton label="Machine settings" className={ACTION} onClick={() => openSettings("machines")}>
        <Settings />
      </IconButton>
    </>
  );
}
