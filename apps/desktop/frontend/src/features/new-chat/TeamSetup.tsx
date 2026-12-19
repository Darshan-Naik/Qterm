import { PillSelect } from "@/features/settings/ui/PillSelect";
import {
  TEAM_APPROVAL_OPTIONS,
  TeamRolesField,
  type TeamApprovalMode,
  type TeamRoleOpt,
} from "@/features/teams";
import { SetupRow } from "./SetupRow";

export type TeamSetupState = { roleIds: string[]; approvalMode: TeamApprovalMode };

export const DEFAULT_TEAM_SETUP: TeamSetupState = { roleIds: [], approvalMode: "autonomous" };

type TeamSetupProps = {
  roles: TeamRoleOpt[];
  value: TeamSetupState;
  onChange: (patch: Partial<TeamSetupState>) => void;
};

/** A team's settings the prompt box doesn't cover: who the lead may hire, and gates. */
export function TeamSetup({ roles, value, onChange }: TeamSetupProps) {
  return (
    <div className="flex flex-col gap-3.5">
      <SetupRow label="Roles">
        <div className="pt-0.5">
          <TeamRolesField roles={roles} value={value.roleIds} onChange={(roleIds) => onChange({ roleIds })} />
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
