import { toast } from "sonner";
import { openSetupTerminal } from "@/features/agent-installs/openSetupTerminal";
import { accountName, recheckAccounts, type AgentAccount } from "@/lib/agentAccounts";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { callOn } from "@/lib/onMachine";
import { prompt } from "@/lib/prompt";
import { uiStore } from "@/store/ui";

/** A sign-in under way: the account it is for and the terminal it runs in. */
export type AccountSignIn = { accountId: string; sessionId: string };

const tried = async (failed: string, work: () => Promise<unknown>): Promise<boolean> => {
  try {
    await work();
    return true;
  } catch (e) {
    toast.error(errorMessage(e, failed));
    return false;
  }
};

/**
 * Makes one more account of an agent's and starts signing in to it. On another
 * machine the sign-in is one that needs no browser there.
 */
export const addAccount = (adapterId: string, name: string, machineId: string) =>
  callOn<AccountSignIn>(machineId, "AgentAccountAdd", adapterId, name, !!machineId);

export const startAccountSignIn = (adapterId: string, accountId: string, machineId: string) =>
  callOn<AccountSignIn>(machineId, "AgentAccountSignIn", adapterId, accountId, !!machineId);

/** Signs in to an account in a terminal the user can see. */
export async function signInToAccount(
  adapterId: string,
  accountId: string,
  machineId = "",
  besidePaneId?: string
): Promise<boolean> {
  const shown = await openSetupTerminal(
    async () => (await startAccountSignIn(adapterId, accountId, machineId)).sessionId,
    "Couldn't start the sign-in",
    besidePaneId
  );
  // It is in the workspace, behind Settings.
  if (shown) uiStore.set({ appMode: "workspace" });
  return shown;
}

/** New sessions run on it from now on. */
export const chooseAccount = (account: AgentAccount, machineId: string) =>
  tried("Couldn't switch accounts", () => callOn(machineId, "AgentAccountUse", account.adapterId, account.id));

export async function renameAccount(account: AgentAccount, machineId: string) {
  const name = await prompt({
    title: "Rename account",
    description: "Left empty, it goes by who is signed in.",
    placeholder: account.email || "Work",
    defaultValue: account.name ?? "",
    confirmLabel: "Rename",
  });
  if (name === null) return;
  await tried("Couldn't rename it", () => callOn(machineId, "AgentAccountRename", account.adapterId, account.id, name));
}

export async function removeAccount(account: AgentAccount, machineId: string) {
  const open = account.sessions;
  const ok = await confirm({
    title: `Remove ${accountName(account)}?`,
    description:
      "It is signed out and its login is deleted. " +
      (open > 0
        ? `${open === 1 ? "The session" : `The ${open} sessions`} on it ${open === 1 ? "goes" : "go"} on with the main account. Nothing said is lost.`
        : "Your sessions and settings stay."),
    confirmLabel: "Remove",
    destructive: true,
  });
  if (!ok) return;
  await tried("Couldn't remove it", () => callOn(machineId, "AgentAccountRemove", account.adapterId, account.id));
}

export const recheckAccount = (adapterId: string, machineId: string) =>
  tried("Couldn't check who is signed in", () => recheckAccounts(adapterId, machineId));
