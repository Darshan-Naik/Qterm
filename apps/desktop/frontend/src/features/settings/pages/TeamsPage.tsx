import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ListTeamRoles, ResetTeamRole, SaveTeamRole } from "../../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageTitle } from "../ui/PageTitle";
import { SettingCard } from "../ui/SettingCard";
import { SectionLabel } from "../ui/SectionLabel";

type Role = {
  id: string;
  name: string;
  label: string;
  description: string;
  systemPrompt: string;
  writes: boolean;
  builtIn?: boolean;
  enabled: boolean;
};

const FIELD =
  "w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-[12.5px] outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** Global team roles library: enable, edit prompts, reset built-ins. */
export function TeamsPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [editing, setEditing] = useState<Role | null>(null);
  const [draft, setDraft] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    void ListTeamRoles()
      .then((list) => setRoles(((list as Role[]) || []).slice()))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const openEdit = (role: Role) => {
    setEditing(role);
    setDraft({ ...role });
  };

  const toggle = async (role: Role, enabled: boolean) => {
    if (role.name === "lead") return;
    try {
      await SaveTeamRole({ ...role, enabled });
      refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not update role"));
    }
  };

  const save = async () => {
    if (!draft || busy) return;
    setBusy(true);
    try {
      await SaveTeamRole(draft);
      toast.success("Role saved");
      setEditing(null);
      setDraft(null);
      refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not save role"));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!editing?.builtIn || busy) return;
    setBusy(true);
    try {
      const restored = (await ResetTeamRole(editing.id)) as Role;
      setDraft({ ...restored, enabled: draft?.enabled ?? restored.enabled });
      toast.success("Role reset to default");
      refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not reset role"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageTitle>Teams</PageTitle>
      <p className="mb-6 text-[13px] leading-snug text-muted-foreground">
        Roles the lead can hire. Disable ones you do not use; edit prompts carefully.
      </p>

      <section className="space-y-2">
        <SectionLabel>Roles library</SectionLabel>
        <SettingCard>
          <div className="divide-y divide-border/60">
            {roles.map((role) => {
              const isLead = role.name === "lead" || role.id === "builtin-lead";
              return (
                <div key={role.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium">{role.label}</span>
                      {role.writes ? (
                        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Writes
                        </span>
                      ) : (
                        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Read-only
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
                      {role.description}
                    </p>
                    <button
                      type="button"
                      className="mt-1 text-[11px] text-muted-foreground hover:text-foreground"
                      onClick={() => openEdit(role)}
                    >
                      Edit
                    </button>
                  </div>
                  <Switch
                    checked={isLead ? true : role.enabled}
                    disabled={isLead}
                    onCheckedChange={(on) => void toggle(role, on)}
                    aria-label={`Enable ${role.label}`}
                  />
                </div>
              );
            })}
          </div>
        </SettingCard>
      </section>

      <Dialog
        open={editing !== null}
        onOpenChange={(next) => {
          if (!next) {
            setEditing(null);
            setDraft(null);
          }
        }}
      >
        <DialogContent size="lg" className="max-h-[min(90vh,720px)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.label || "Role"}</DialogTitle>
            <DialogDescription>
              Prompt text is delivered when a member is hired under this role.
            </DialogDescription>
          </DialogHeader>
          {draft ? (
            <div className="mt-3 space-y-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-muted-foreground">Label</span>
                <input
                  className={FIELD}
                  value={draft.label}
                  onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-muted-foreground">When to hire</span>
                <textarea
                  className={`${FIELD} min-h-[64px] resize-y`}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  rows={3}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-muted-foreground">System prompt</span>
                <textarea
                  className={`${FIELD} min-h-[160px] resize-y leading-relaxed`}
                  value={draft.systemPrompt}
                  onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })}
                  rows={10}
                />
              </label>
              <label className="flex items-center justify-between gap-3">
                <span className="text-[12px] text-muted-foreground">May edit files</span>
                <Switch
                  checked={draft.writes}
                  onCheckedChange={(on) => setDraft({ ...draft, writes: on })}
                />
              </label>
            </div>
          ) : null}
          <DialogFooter className="mt-4">
            {editing?.builtIn ? (
              <Button variant="ghost" className="mr-auto" disabled={busy} onClick={() => void reset()}>
                Reset
              </Button>
            ) : (
              <span className="mr-auto" />
            )}
            <Button
              variant="ghost"
              onClick={() => {
                setEditing(null);
                setDraft(null);
              }}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button onClick={() => void save()} disabled={busy || !draft?.label.trim()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
