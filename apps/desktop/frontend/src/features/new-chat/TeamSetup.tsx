import { PillSelect } from "@/features/settings/ui/PillSelect";
import {
  DEFAULT_TEAM_ROSTER,
  TEAM_APPROVAL_OPTIONS,
  TeamRosterField,
  type TeamApprovalMode,
  type TeamRoleOpt,
  type TeamRoster,
} from "@/features/teams";
import { SetupRow } from "./SetupRow";

export type TeamSetupState = { roster: TeamRoster; approvalMode: TeamApprovalMode };

export const DEFAULT_TEAM_SETUP: TeamSetupState = { roster: DEFAULT_TEAM_ROSTER, approvalMode: "autonomous" };

type TeamSetupProps = {
  roles: TeamRoleOpt[];
  /** The roles in force: picked, else the project's usual ones. */
  roleIds: string[];
  value: TeamSetupState;
  onChange: (patch: Partial<TeamSetupState>) => void;
};

/** A team's settings the prompt box doesn't cover: who the lead may hire, and gates. */
export function TeamSetup({ roles, roleIds, value, onChange }: TeamSetupProps) {
  return (
    <div className="flex flex-col gap-3.5">
      <SetupRow label="Roles">
        <div className="pt-0.5">
          <TeamRosterField
            roles={roles}
            roleIds={roleIds}
            value={value.roster}
            onChange={(roster) => onChange({ roster })}
          />
        </div>
      </SetupRow>
      <SetupRow label="Approval">
        <PillSelect
          value={value.approvalMode}
          options={TEAM_APPROVAL_OPTIONS}
          onChange={(v) => onChange({ approvalMode: v as TeamApprovalMode })}
        />
      </SetupRow>
    </div>
  );
}
