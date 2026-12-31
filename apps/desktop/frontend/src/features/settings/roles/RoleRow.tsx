import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { providerLabel } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { RoleIcon } from "./RoleIcon";
import { isLeadRole, roleFacts, type Role } from "./roleModel";

/** A role the lead can hire: what it is for, and whether it is on. */
export function RoleRow({ role, onEdit, onToggle }: { role: Role; onEdit: () => void; onToggle: (on: boolean) => void }) {
  const lead = isLeadRole(role);
  const on = lead || role.enabled;
  return (
    <div className="flex items-center gap-3 px-5 py-3">
      <RoleIcon role={role} className={cn("size-4 shrink-0 text-muted-foreground", !on && "opacity-55")} />
      <div className={cn("min-w-0 flex-1", !on && "opacity-55")}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{role.label}</span>
          <code className="font-mono text-meta text-muted-foreground">{role.name}</code>
          {role.builtIn ? null : (
            <span className="rounded bg-primary/15 px-1.5 py-0.5 text-micro font-medium text-primary">Yours</span>
          )}
        </div>
        {role.description ? <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{role.description}</p> : null}
        <p className="mt-0.5 text-meta text-muted-foreground">{roleFacts(role, providerLabel)}</p>
      </div>
      <Button size="sm" variant="ghost" className="shrink-0 text-muted-foreground" onClick={onEdit}>
        <Pencil className="size-3.5" />
        Edit
      </Button>
      <Switch
        checked={on}
        disabled={lead}
        title={lead ? "The lead is always on" : undefined}
        onCheckedChange={onToggle}
        aria-label={`Enable ${role.label}`}
      />
    </div>
  );
}
