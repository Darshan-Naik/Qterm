import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import {
  checkSharedServer,
  moveToShared,
  removeSharedServer,
  setServerAgent,
  signOutOfServer,
  type FoundServer,
  type SharedServer,
} from "./sharedServers";
import { foundLine } from "./serverLines";
import { invalidateSharedServers, patchSharedServer } from "./useSharedServers";

/** Asks a server whether it answers, and what it offers. */
export async function checkServer(machineId: string, id: string): Promise<void> {
  patchSharedServer(machineId, id, (s) => ({ ...s, status: "checking" }));
  try {
    const now = await checkSharedServer(machineId, id);
    patchSharedServer(machineId, id, () => now);
  } catch (e) {
    toast.error(errorMessage(e, "Couldn't check the server"));
    invalidateSharedServers(machineId);
  }
}

/** Reads it all again, the agents' own settings too, and asks every server. */
export async function refreshServers(machineId: string, servers: readonly SharedServer[]): Promise<void> {
  invalidateSharedServers(machineId);
  await Promise.all(servers.map((s) => checkServer(machineId, s.id)));
}

export async function switchServerAgent(machineId: string, server: SharedServer, adapterId: string, on: boolean): Promise<void> {
  patchSharedServer(machineId, server.id, (s) => ({
    ...s,
    offFor: on ? s.offFor.filter((a) => a !== adapterId) : [...s.offFor, adapterId],
  }));
  try {
    await setServerAgent(machineId, server.id, adapterId, on);
  } catch (e) {
    toast.error(errorMessage(e, "Couldn't change that"));
    invalidateSharedServers(machineId);
  }
}

export async function signOutServer(machineId: string, server: SharedServer): Promise<void> {
  const ok = await confirm({
    title: `Sign out of ${server.name}?`,
    description: "No agent can use it until you sign in again.",
    confirmLabel: "Sign out",
  });
  if (!ok) return;
  try {
    await signOutOfServer(machineId, server.id);
  } catch (e) {
    toast.error(errorMessage(e, "Couldn't sign out"));
  }
  invalidateSharedServers(machineId);
}

/** True once it is gone. */
export async function removeServer(machineId: string, server: SharedServer): Promise<boolean> {
  const ok = await confirm({
    title: `Remove ${server.name}?`,
    description: "New sessions no longer get it. Its saved keys and sign-in are deleted.",
    confirmLabel: "Remove",
    destructive: true,
  });
  if (!ok) return false;
  try {
    await removeSharedServer(machineId, server.id);
    return true;
  } catch (e) {
    toast.error(errorMessage(e, "Couldn't remove the server"));
    return false;
  } finally {
    invalidateSharedServers(machineId);
  }
}

const take = (machineId: string, s: FoundServer, keep: boolean) =>
  moveToShared(machineId, s.name, s.agents.map((a) => a.adapterId), keep);

/** Shares a server of the agents' own, and leaves theirs or takes it out. */
export async function shareServer(machineId: string, server: FoundServer, keep: boolean): Promise<void> {
  try {
    await take(machineId, server, keep);
    toast.success(keep ? `Copied ${server.name} to Qterm` : `Moved ${server.name} to Qterm`);
  } catch (e) {
    toast.error(errorMessage(e, `Couldn't ${keep ? "copy" : "move"} ${server.name}`));
  } finally {
    invalidateSharedServers(machineId);
  }
}

export async function shareAllServers(machineId: string, servers: readonly FoundServer[]): Promise<void> {
  const ok = await confirm({
    title: `Move ${servers.length} servers to Qterm?`,
    description: "They are taken out of these agents' own settings, and every agent gets all of them in new sessions.",
    items: servers.map((s) => `${s.name}\n${foundLine(s)}`),
    confirmLabel: "Move all",
  });
  if (!ok) return;
  let moved = 0;
  const failed: string[] = [];
  // One after the other: several may be in the same agent's settings file.
  for (const server of servers) {
    try {
      await take(machineId, server, false);
      moved++;
    } catch (e) {
      failed.push(`${server.name}: ${errorMessage(e, "not moved")}`);
    }
  }
  invalidateSharedServers(machineId);
  if (moved > 0) toast.success(moved === 1 ? "Moved 1 server to Qterm" : `Moved ${moved} servers to Qterm`);
  if (failed.length > 0) toast.error(`Couldn't move ${failed.length === 1 ? "1 server" : `${failed.length} servers`}`, { description: failed.join("\n") });
}
