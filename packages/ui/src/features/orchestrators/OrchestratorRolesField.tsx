import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { OrchestratorRoleOpt } from "./OrchestratorEditorDialog";

type OrchestratorRolesFieldProps = {
  roles: OrchestratorRoleOpt[];
  /** Picked role ids; empty means all of them. */
  value: string[];
  onChange: (ids: string[]) => void;
};

/** The roles an orchestrator's lead may hire, as toggles. None picked means any. */
export function OrchestratorRolesField({ roles, value, onChange }: OrchestratorRolesFieldProps) {
  const all = value.length === 0;
  const toggle = (id: string) => {
    const current = all ? roles.map((r) => r.id) : value;
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    // An empty list already means any role, so the last one stays on.
    if (next.length === 0) return;
    // Every role picked reads the same as none: the lead may hire any.
    onChange(next.length === roles.length ? [] : next);
  };
  if (roles.length === 0) {
    return <span className="text-sm text-muted-foreground">No roles enabled</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Roles the lead may hire">
      {roles.map((role) => {
        const on = all || value.includes(role.id);
        return (
          <button
            key={role.id}
            type="button"
            aria-pressed={on}
            title={role.description || undefined}
            onClick={() => toggle(role.id)}
            className={cn(
              "inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs transition-colors",
              on
                ? "border-foreground/25 bg-accent text-foreground"
                : "border-input/80 text-muted-foreground hover:bg-hover hover:text-foreground"
            )}
          >
            {on ? <Check className="size-3" /> : null}
            {role.label}
            {role.writes ? <span className="text-micro text-muted-foreground">writes</span> : null}
          </button>
        );
      })}
    </div>
  );
}
