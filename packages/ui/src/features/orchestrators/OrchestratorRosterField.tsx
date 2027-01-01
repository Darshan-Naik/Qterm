import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { CHEVRON_TURN } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { OrchestratorRoleOpt } from "./OrchestratorEditorDialog";
import { OrchestratorRolesField } from "./OrchestratorRolesField";
import type { OrchestratorRoster } from "./orchestratorRoster";

type OrchestratorRosterFieldProps = {
  roles: OrchestratorRoleOpt[];
  /** The roles in force (see `rosterRoleIds`). */
  roleIds: string[];
  value: OrchestratorRoster;
  onChange: (next: OrchestratorRoster) => void;
  /** Show the role toggles directly, without folding them behind a disclosure row. */
  alwaysOpen?: boolean;
};

/**
 * Who the lead may hire, folded to a line by default: most start without changing it.
 * A changed pick can be kept for the project's next orchestrators.
 */
export function OrchestratorRosterField({
  roles,
  roleIds,
  value,
  onChange,
  alwaysOpen = false,
}: OrchestratorRosterFieldProps) {
  const [open, setOpen] = useState(false);
  if (roles.length === 0) {
    return <p className="flex h-8 items-center text-sm text-status-waiting">Turn on a role in Settings first</p>;
  }
  const body = (
    <div className={cn("flex flex-col gap-2.5", !alwaysOpen && "border-t border-border/60 px-2.5 py-2.5")}>
      <OrchestratorRolesField
        roles={roles}
        value={roleIds}
        onChange={(next) => onChange({ ...value, roleIds: next })}
      />
      {value.roleIds ? (
        <label className="flex w-fit items-center gap-2 text-meta text-muted-foreground">
          <input
            type="checkbox"
            className="accent-primary"
            checked={value.remember}
            onChange={(e) => onChange({ ...value, remember: e.target.checked })}
          />
          Remember for this project
        </label>
      ) : null}
    </div>
  );
  if (alwaysOpen) return body;
  const all = roleIds.length === 0;
  return (
    <div className="overflow-hidden rounded-md border border-input">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-[30px] w-full items-center gap-2 px-2.5 text-left text-sm transition-colors hover:bg-hover focus-ring-inset"
      >
        <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground", CHEVRON_TURN, open && "rotate-90")} />
        <span className="min-w-0 flex-1 truncate text-foreground">
          {all ? `All ${roles.length} roles available` : `${roleIds.length} of ${roles.length} roles`}
        </span>
        <span className="shrink-0 text-meta text-muted-foreground">{open ? "Hide" : "Change"}</span>
      </button>
      <Reveal open={open}>{body}</Reveal>
    </div>
  );
}
