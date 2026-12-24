import { RunAgentCLIInstaller, RunAgentSignIn } from "../../../wailsjs/go/main/App";
import { openSetupTerminal } from "./openSetupTerminal";

/** Runs an agent's installer in a new terminal. */
export function runAgentInstaller(adapterId: string, besidePaneId?: string): Promise<boolean> {
  return openSetupTerminal(() => RunAgentCLIInstaller(adapterId), "Couldn't start the installer", besidePaneId);
}

/** Signs in to an agent in a new terminal. */
export function runAgentSignIn(adapterId: string, besidePaneId?: string): Promise<boolean> {
  return openSetupTerminal(() => RunAgentSignIn(adapterId), "Couldn't start the sign-in", besidePaneId);
}
