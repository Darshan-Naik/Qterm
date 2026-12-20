import { PillSelect } from "@/features/settings/ui/PillSelect";
import {
  ORCHESTRATOR_APPROVAL_OPTIONS,
  OrchestratorRolesField,
  type OrchestratorApprovalMode,
  type OrchestratorRoleOpt,
} from "@/features/orchestrators";
import { SetupRow } from "./SetupRow";

export type OrchestratorSetupState = { roleIds: string[]; approvalMode: OrchestratorApprovalMode };

export const DEFAULT_ORCHESTRATOR_SETUP: OrchestratorSetupState = { roleIds: [], approvalMode: "autonomous" };

type OrchestratorSetupProps = {
  roles: OrchestratorRoleOpt[];
  value: OrchestratorSetupState;
  onChange: (patch: Partial<OrchestratorSetupState>) => void;
};

/** An orchestrator's settings the prompt box doesn't cover: who the lead may hire, and gates. */
export function OrchestratorSetup({ roles, value, onChange }: OrchestratorSetupProps) {
  return (
    <div className="flex flex-col gap-3.5">
      <SetupRow label="Roles">
        <div className="pt-0.5">
          <OrchestratorRolesField roles={roles} value={value.roleIds} onChange={(roleIds) => onChange({ roleIds })} />
        </div>
      </SetupRow>
      <SetupRow label="Approval">
        <PillSelect
          value={value.approvalMode}
          options={ORCHESTRATOR_APPROVAL_OPTIONS}
          onChange={(v) => onChange({ approvalMode: v as OrchestratorApprovalMode })}
        />
      </SetupRow>
    </div>
  );
}
