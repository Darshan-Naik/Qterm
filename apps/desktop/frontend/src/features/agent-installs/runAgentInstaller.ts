import { MachineInstallAgent, MachineSignInAgent, RunAgentCLIInstaller, RunAgentSignIn } from "../../../wailsjs/go/main/App";
import { openSetupTerminal } from "./openSetupTerminal";

/** Installs an agent in a new terminal, on a machine of the user's when one is given. */
export function runAgentInstaller(adapterId: string, besidePaneId?: string, machineId = ""): Promise<boolean> {
  return openSetupTerminal(
    () => (machineId ? MachineInstallAgent(machineId, adapterId) : RunAgentCLIInstaller(adapterId)),
    "Couldn't start the installer",
    besidePaneId
  );
}

/** Signs in to an agent in a new terminal, on a machine of the user's when one is given. */
export function runAgentSignIn(adapterId: string, besidePaneId?: string, machineId = ""): Promise<boolean> {
  return openSetupTerminal(
    () => (machineId ? MachineSignInAgent(machineId, adapterId) : RunAgentSignIn(adapterId)),
    "Couldn't start the sign-in",
    besidePaneId
  );
}
