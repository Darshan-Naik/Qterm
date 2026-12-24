import type { OrchestratorRoleOpt } from "./OrchestratorEditorDialog";
import { OrchestratorRolesField } from "./OrchestratorRolesField";
import type { OrchestratorRoster } from "./orchestratorRoster";

type OrchestratorRosterFieldProps = {
  roles: OrchestratorRoleOpt[];
  /** The roles in force (see `rosterRoleIds`). */
  roleIds: string[];
  value: OrchestratorRoster;
  onChange: (next: OrchestratorRoster) => void;
};

/** Who the lead may hire; a changed pick can be kept for the project's next orchestrators. */
export function OrchestratorRosterField({ roles, roleIds, value, onChange }: OrchestratorRosterFieldProps) {
  return (
    <div className="space-y-2">
      <OrchestratorRolesField roles={roles} value={roleIds} onChange={(next) => onChange({ ...value, roleIds: next })} />
      {value.roleIds ? (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-[12px] text-muted-foreground">
          <input
            type="checkbox"
            checked={value.remember}
            onChange={(e) => onChange({ ...value, remember: e.target.checked })}
          />
          Remember for this project
        </label>
      ) : null}
    </div>
  );
}
