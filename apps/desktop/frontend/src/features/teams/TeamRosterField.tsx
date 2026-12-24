import type { TeamRoleOpt } from "./TeamEditorDialog";
import { TeamRolesField } from "./TeamRolesField";
import type { TeamRoster } from "./teamRoster";

type TeamRosterFieldProps = {
  roles: TeamRoleOpt[];
  /** The roles in force (see `rosterRoleIds`). */
  roleIds: string[];
  value: TeamRoster;
  onChange: (next: TeamRoster) => void;
};

/** Who the lead may hire; a changed pick can be kept for the project's next teams. */
export function TeamRosterField({ roles, roleIds, value, onChange }: TeamRosterFieldProps) {
  return (
    <div className="space-y-2">
      <TeamRolesField roles={roles} value={roleIds} onChange={(next) => onChange({ ...value, roleIds: next })} />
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
