import { useState, type ReactNode } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { RoleAgentsField } from "./RoleAgentsField";
import { roleIconKey } from "./RoleIcon";
import { RoleIconGrid } from "./RoleIconGrid";
import { hireIdFrom, isLeadRole, parseList, type Role } from "./roleModel";

const field = (label: string, control: ReactNode) => (
  <label className="block space-y-1.5">
    <span className="block text-meta font-medium text-muted-foreground">{label}</span>
    {control}
  </label>
);

/** A role's name, what it runs on and what it is told. One with no id is new. */
export function RoleDialog({
  role,
  agents,
  busy,
  onClose,
  onSave,
  onReset,
  onDelete,
}: {
  role: Role;
  agents: AgentAdapter[];
  busy: boolean;
  onClose: () => void;
  onSave: (role: Role) => void;
  onReset: () => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(role);
  // As typed; read into a list on saving.
  const [skills, setSkills] = useState((role.requiredSkills ?? []).join(", "));
  const [resources, setResources] = useState((role.resources ?? []).join(", "));
  // A new role's id follows its name until the user writes one.
  const [ownId, setOwnId] = useState(role.id !== "");
  const isNew = role.id === "";
  const patch = (next: Partial<Role>) => setDraft((now) => ({ ...now, ...next }));
  const name = draft.builtIn ? draft.name : hireIdFrom(draft.name || draft.label);

  const save = () =>
    onSave({
      ...draft,
      name,
      label: draft.label.trim(),
      icon: roleIconKey(draft),
      requiredSkills: parseList(skills),
      resources: parseList(resources),
    });

  const nonTextDirty =
    roleIconKey(draft) !== roleIconKey(role) ||
    draft.writes !== role.writes ||
    JSON.stringify(draft.agents ?? []) !== JSON.stringify(role.agents ?? []);

  return (
    <Dialog open dirty={nonTextDirty} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "New role" : role.label}</DialogTitle>
          <DialogDescription>What a member hired for it is told and works by.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            {field(
              "Name",
              <Input
                autoFocus={isNew}
                className="h-8 text-sm"
                placeholder="Security auditor"
                value={draft.label}
                onChange={(e) => patch({ label: e.target.value, ...(ownId ? {} : { name: hireIdFrom(e.target.value) }) })}
              />,
            )}
            {field(
              "Hire id",
              <Input
                className="h-8 font-mono text-xs"
                placeholder="security-auditor"
                value={draft.name}
                disabled={draft.builtIn}
                onChange={(e) => {
                  setOwnId(true);
                  patch({ name: e.target.value });
                }}
              />,
            )}
          </div>

          <div className="space-y-1.5">
            <span className="block text-meta font-medium text-muted-foreground">Icon</span>
            <RoleIconGrid value={roleIconKey(draft)} onChange={(icon) => patch({ icon })} />
          </div>

          <RoleAgentsField
            value={draft.agents ?? []}
            agents={agents}
            isLead={isLeadRole(draft)}
            onChange={(next) => patch({ agents: next })}
          />

          {field(
            "When to hire",
            <Textarea rows={2} className="text-sm" value={draft.description} onChange={(e) => patch({ description: e.target.value })} />,
          )}
          {field(
            "System prompt",
            <Textarea
              rows={8}
              className="font-mono text-xs leading-relaxed"
              value={draft.systemPrompt}
              onChange={(e) => patch({ systemPrompt: e.target.value })}
            />,
          )}

          <div className="grid grid-cols-2 gap-3">
            {field(
              "Skills it must invoke",
              <Input
                className="h-8 font-mono text-xs"
                placeholder="typescript, testing"
                value={skills}
                onChange={(e) => setSkills(e.target.value)}
              />,
            )}
            {field(
              "Resources to read first",
              <Input
                className="h-8 font-mono text-xs"
                placeholder="docs/architecture.md, README.md"
                value={resources}
                onChange={(e) => setResources(e.target.value)}
              />,
            )}
          </div>

          <div className="flex min-h-8 items-center justify-between gap-3 rounded-md border border-input px-3 py-1.5">
            <span className="text-sm">May edit files</span>
            <Switch checked={draft.writes} aria-label="May edit files" onCheckedChange={(writes) => patch({ writes })} />
          </div>
        </DialogBody>
        <DialogFooter>
          {isNew ? null : draft.builtIn ? (
            <Button variant="ghost" size="sm" className="mr-auto text-muted-foreground" disabled={busy} onClick={onReset}>
              <RotateCcw className="size-3.5" />
              Reset
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto text-destructive hover:text-destructive"
              disabled={busy}
              onClick={onDelete}
            >
              <Trash2 className="size-3.5" />
              Delete
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" onClick={save} disabled={busy || !draft.label.trim() || !name}>
            {isNew ? "Create" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
