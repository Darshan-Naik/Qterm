import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { createDrawerTerminal, deleteDrawerTerminal, splitDrawerTerminal } from "@/lib/terminalPanel";

// The bottom panel's actions as its buttons and menus call them: what goes
// wrong is said in a toast.

const said = (work: Promise<unknown>, failed: string) => void work.catch((e) => toast.error(errorMessage(e, failed)));

export const newTerminalIn = (scope: string) => said(createDrawerTerminal(scope), "Could not create terminal");
export const splitTerminalIn = (scope: string) => said(splitDrawerTerminal(scope), "Could not split terminal");
export const deleteTerminal = (id: string) => said(deleteDrawerTerminal(id), "Could not delete terminal");
