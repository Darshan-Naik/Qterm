import { useState } from "react";
import { AnimatePresence } from "motion/react";
import { setQueryData, useQuery } from "qortex-query-react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import {
  DeleteOrchestratorRole,
  ListOrchestratorRoles,
  ResetOrchestratorRole,
  SaveCustomOrchestratorRole,
} from "../../../../wailsjs/go/main/App";
import { RoleDialog } from "../roles/RoleDialog";
import { enabledRoles, MIN_ROLES, newRole, type Role } from "../roles/roleModel";
import { RoleRow } from "../roles/RoleRow";
import { SettingsGroup } from "../ui/SettingsGroup";

const KEY = ["orchestrator-roles"] as const;
const readRoles = async () => ((await ListOrchestratorRoles()) ?? []) as Role[];

/** Settings › Orchestrators: the roles every lead hires from. */
export function OrchestratorsPage() {
  const roles = useQuery(KEY, { fetcher: readRoles, persist: true, refetchOnSubscribe: "always" }).data ?? [];
  const { adapters: agents } = useInstalledAdapters(true, "crew");
  const [editing, setEditing] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);

  /** Makes a change, then shows the list as it was left. False when it couldn't be made. */
  const change = async (what: string, run: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    try {
      await run();
      setQueryData(KEY, await readRoles());
      return true;
    } catch (e) {
      toast.error(errorMessage(e, `Couldn't ${what} the role`));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = (role: Role) => change("save", () => SaveCustomOrchestratorRole(role as never));

  const reset = async (role: Role) => {
    const sure = await confirm({
      title: `Reset “${role.label}”?`,
      description: "The app's own text replaces your edits.",
      confirmLabel: "Reset",
      destructive: true,
    });
    if (sure && (await change("reset", () => ResetOrchestratorRole(role.id)))) setEditing(null);
  };
  const remove = async (role: Role) => {
    const sure = await confirm({
      title: `Delete “${role.label}”?`,
      description: "Leads can no longer hire this role.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (sure && (await change("delete", () => DeleteOrchestratorRole(role.id)))) setEditing(null);
  };

  return (
    <>
      <SettingsGroup
        title="Roles"
        action={
          <div className="flex items-center gap-2">
            {roles.length > 0 && enabledRoles(roles) < MIN_ROLES ? (
              <span className="text-meta text-status-waiting">Turn on one more, or no orchestrator can start.</span>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => setEditing(newRole())}>
              <Plus className="size-3.5" />
              Add role
            </Button>
          </div>
        }
      >
        {roles.map((role) => (
          <RoleRow
            key={role.id}
            role={role}
            onEdit={() => setEditing(role)}
            onToggle={(enabled) => void save({ ...role, enabled })}
          />
        ))}
      </SettingsGroup>

      <AnimatePresence>
        {editing ? (
          <RoleDialog
            key={editing.id}
            role={editing}
            agents={agents}
            busy={busy}
            onClose={() => setEditing(null)}
            onSave={(role) => void save(role).then((saved) => saved && setEditing(null))}
            onReset={() => void reset(editing)}
            onDelete={() => void remove(editing)}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
