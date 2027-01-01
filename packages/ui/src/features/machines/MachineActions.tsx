import { FolderPlus, RefreshCw, Settings } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { useMachine } from "@/lib/machines";
import { machineTone } from "@/lib/machineNames";
import { MachineConnect } from "../../../wailsjs/go/main/App";
import { openMachineFolder } from "./machineDialogs";
import { openMachineSettings } from "./shownMachine";

const ACTION = "size-5 opacity-0 [&_svg]:size-3 group-hover/grp:opacity-100 group-focus-within/grp:opacity-100";

/** What can be done with a machine, beside its name in the sidebar. */
export function MachineActions({ machineId, name }: { machineId: string; name: string }) {
  const machine = useMachine(machineId);
  const status = machine?.status ?? "off";
  const tone = machineTone(status);
  return (
    <>
      {status === "connected" ? (
        <IconButton label={`Add project on ${name}`} className={ACTION} onClick={() => openMachineFolder(machineId)}>
          <FolderPlus />
        </IconButton>
      ) : tone !== "busy" ? (
        // Always in view: nothing of it can be worked with until this is done.
        <IconButton label={`Connect to ${name}`} className="size-5 [&_svg]:size-3" onClick={() => (machine?.signIn ? openMachineSettings(machineId) : void MachineConnect(machineId))}>
          <RefreshCw />
        </IconButton>
      ) : null}
      <IconButton label="Machine settings" className={ACTION} onClick={() => openMachineSettings(machineId)}>
        <Settings />
      </IconButton>
    </>
  );
}
