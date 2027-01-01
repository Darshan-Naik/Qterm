import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { homeOnMachine, type Machine } from "@/lib/machineNames";
import { prompt } from "@/lib/prompt";
import { createTerminal } from "@/lib/sessions";
import { openMachineSettings } from "./shownMachine";
import { uiStore } from "@/store/ui";
import {
  MachineConnect,
  MachineDisconnect,
  MachineRemove,
  MachineRename,
  MachineSetAddress,
  MachineSetHidden,
  MachineUpdate,
} from "../../../wailsjs/go/main/App";

const attempt = (work: Promise<unknown>, failed: string) => void work.catch((e) => toast.error(errorMessage(e, failed)));

export const connectMachine = (m: Machine) => attempt(MachineConnect(m.id), "Could not connect");
/** Lists a machine in the sidebar, or keeps it out of it. What runs there goes on either way. */
export const listMachine = (m: Machine, listed: boolean) =>
  attempt(MachineSetHidden(m.id, !listed), "Could not change the sidebar");

/** Gets a machine back that can't be reached: on its page when it has to be signed in to first. */
export const reachMachine = (m: Machine) => (m.signIn ? openMachineSettings(m.id) : connectMachine(m));
export const disconnectMachine = (m: Machine) => attempt(MachineDisconnect(m.id), "Could not disconnect");

export async function renameMachine(m: Machine) {
  const name = await prompt({ title: "Rename machine", defaultValue: m.name, confirmLabel: "Rename" });
  if (name?.trim()) attempt(MachineRename(m.id, name.trim()), "Could not rename the machine");
}

export async function moveMachine(m: Machine) {
  const address = await prompt({ title: `Address of ${m.name}`, defaultValue: m.address, confirmLabel: "Save and connect" });
  if (address?.trim() && address.trim() !== m.address) {
    attempt(MachineSetAddress(m.id, address.trim()), "Could not change the address");
  }
}

export async function updateMachine(m: Machine) {
  const ok = await confirm({
    title: `Update ${m.name} now?`,
    description: "Agents at work there are stopped, and its terminals start over. It updates by itself once they are done.",
    confirmLabel: "Update now",
    destructive: true,
  });
  if (ok) attempt(MachineUpdate(m.id), "Could not update the machine");
}

/** True once it is gone. */
export async function removeMachine(m: Machine, uninstall: boolean): Promise<boolean> {
  const ok = await confirm({
    title: uninstall ? `Remove Qterm from ${m.name}?` : `Remove ${m.name}?`,
    description: uninstall
      ? "Its sessions are ended and Qterm's program is deleted from it. Your project folders are kept."
      : "It leaves your sidebar. Its sessions keep running, and are there if you add it again.",
    confirmLabel: uninstall ? "End sessions and remove" : "Remove",
    destructive: true,
  });
  if (!ok) return false;
  try {
    await MachineRemove(m.id, uninstall);
    return true;
  } catch (e) {
    toast.error(errorMessage(e, "Could not remove the machine"));
    return false;
  }
}

/** A terminal on it, in its home folder. */
export async function openTerminalOn(m: Machine) {
  try {
    await createTerminal(homeOnMachine(m.id));
    uiStore.set({ appMode: "workspace" });
  } catch (e) {
    toast.error(errorMessage(e, "Could not open a terminal"));
  }
}
