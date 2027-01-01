import { Segmented } from "@/components/ui/segmented";
import type { OrchestratorApprovalMode } from "./orchestratorApproval";

const OPTIONS: { value: OrchestratorApprovalMode; label: string }[] = [
  { value: "autonomous", label: "Autonomous" },
  { value: "gated", label: "Gated" },
];

type ApprovalModeFieldProps = {
  value: OrchestratorApprovalMode;
  onChange: (mode: OrchestratorApprovalMode) => void;
};

/** How much of an orchestrator's work waits for the user. */
export function ApprovalModeField({ value, onChange }: ApprovalModeFieldProps) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      <Segmented label="Involvement" value={value} options={OPTIONS} onChange={onChange} />
      <span className="text-meta leading-snug text-muted-foreground">
        {value === "gated"
          ? "Stops for your approval at each handoff."
          : "Runs end to end. You can still interrupt anyone."}
      </span>
    </div>
  );
}
