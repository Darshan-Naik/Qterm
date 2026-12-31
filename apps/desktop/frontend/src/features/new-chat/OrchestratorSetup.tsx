import { PillSelect } from "@/features/settings/ui/PillSelect";
import {
  DEFAULT_ROSTER,
  ORCHESTRATOR_APPROVAL_OPTIONS,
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
    <div className="flex flex-col gap-3.5">
      <FormRow label="Roles">
        <div className="pt-0.5">
          <OrchestratorRosterField
            roles={roles}
            roleIds={roleIds}
            value={value.roster}
            onChange={(roster) => onChange({ roster })}
          />
        </div>
      </FormRow>
      <FormRow label="Approval">
        <PillSelect
          value={value.approvalMode}
          options={ORCHESTRATOR_APPROVAL_OPTIONS}
          onChange={(v) => onChange({ approvalMode: v as OrchestratorApprovalMode })}
        />
      </FormRow>
    </div>
  );
}
