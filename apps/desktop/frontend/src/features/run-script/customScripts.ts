import { useSyncExternalStore } from "react";
import { invalidateQuery } from "qortex-query-react";
import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { RemoveCustomScript, SaveCustomScript } from "../../../wailsjs/go/main/App";
import { scriptsKey } from "./useProjectScripts";

// The user's own scripts of a project: kept with it, so its worktrees have them
// too. The menu and the palette both open the one dialog for them.

export type ScriptDraft = {
  projectId: string;
  dir: string;
  /** Unset for a new one. */
  id?: string;
  name: string;
  command: string;
  /** Names its other scripts of the user's own have. */
  taken: string[];
};

let draft: ScriptDraft | null = null;
const listeners = new Set<() => void>();

function put(next: ScriptDraft | null) {
  draft = next;
  for (const listener of listeners) listener();
}

export const editCustomScript = (next: ScriptDraft) => put(next);
export const closeCustomScript = () => put(null);

export function useScriptDraft(): ScriptDraft | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => draft,
  );
}

/** False when it couldn't be saved, which has been said. */
export async function saveCustomScript({ projectId, dir, id = "", name, command }: ScriptDraft): Promise<boolean> {
  try {
    await SaveCustomScript(projectId, { id, name, command });
    invalidateQuery(scriptsKey(projectId, dir));
    return true;
  } catch (e) {
    toast.error(errorMessage(e, "Could not save the script"));
    return false;
  }
}

export async function removeCustomScript(script: { projectId: string; dir: string; id: string; name: string }) {
  const sure = await confirm({ title: `Delete script “${script.name}”?`, confirmLabel: "Delete", destructive: true });
  if (!sure) return;
  try {
    await RemoveCustomScript(script.projectId, script.id);
    invalidateQuery(scriptsKey(script.projectId, script.dir));
  } catch (e) {
    toast.error(errorMessage(e, "Could not delete the script"));
  }
}
