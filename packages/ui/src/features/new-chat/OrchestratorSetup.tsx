import {
  ApprovalModeField,
  OrchestratorRosterField,
  type OrchestratorRoleOpt,
} from "@/features/orchestrators";
import { FormGrid } from "@/components/form/FormGrid";
import { FormRow } from "@/components/form/FormRow";
import type { OrchestratorSetupState } from "./setupDefaults";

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
    <FormGrid>
      <FormRow label="Team" compact>
        <OrchestratorRosterField
          roles={roles}
          roleIds={roleIds}
          value={value.roster}
          onChange={(roster) => onChange({ roster })}
          alwaysOpen
        />
      </FormRow>
      <FormRow label="Involvement" compact>
        <ApprovalModeField value={value.approvalMode} onChange={(approvalMode) => onChange({ approvalMode })} />
      </FormRow>
    </FormGrid>
  );
}
