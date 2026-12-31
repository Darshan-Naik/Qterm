import {
  ApprovalModeField,
  DEFAULT_ROSTER,
  OrchestratorRosterField,
  type OrchestratorApprovalMode,
  type OrchestratorRoleOpt,
  type OrchestratorRoster,
} from "@/features/orchestrators";
import { FormRow } from "@/components/form/FormRow";

export type OrchestratorSetupState = { roster: OrchestratorRoster; approvalMode: OrchestratorApprovalMode };

export const DEFAULT_ORCHESTRATOR_SETUP: OrchestratorSetupState = { roster: DEFAULT_ROSTER, approvalMode: "autonomous" };

type OrchestratorSetupProps = {
  roles: OrchestratorRoleOpt[];
  /** The roles in force: picked, else the project's usual ones. */
  roleIds: string[];
  value: OrchestratorSetupState;
  onChange: (patch: Partial<OrchestratorSetupState>) => void;
};

/** An orchestrator's settings the prompt box doesn't cover: who the lead may hire, and gates. */
export function OrchestratorSetup({ roles, roleIds, value, onChange }: OrchestratorSetupProps) {
  return (
    <div className="flex flex-col gap-3">
      <FormRow label="Team">
        <OrchestratorRosterField
          roles={roles}
          roleIds={roleIds}
          value={value.roster}
          onChange={(roster) => onChange({ roster })}
        />
      </FormRow>
      <FormRow label="Involvement" compact>
        <ApprovalModeField value={value.approvalMode} onChange={(approvalMode) => onChange({ approvalMode })} />
      </FormRow>
    </div>
  );
}
