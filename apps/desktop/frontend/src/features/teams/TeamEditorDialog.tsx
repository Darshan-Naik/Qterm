import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { CreateTeam, DefaultAdapterID } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { focusSession, isUnbound } from "@/lib/sessions";
import { useUI } from "@/store/ui";
import type { AgentCLIOption } from "./adapterLabels";

export type TeamRoleOpt = { id: string; name: string; label: string; enabled: boolean };

type MemberDraft = {
  key: number;
  roleId: string;
  role: string;
  name: string;
  adapterId: string;
};

let draftKeySeq = 1;

export function TeamEditorDialog({
  open,
  initialProjectId = "",
  adapters,
  roles,
  onClose,
  onCreated,
}: {
  open: boolean;
  initialProjectId?: string;
  adapters: AgentCLIOption[];
  roles: TeamRoleOpt[];
  onClose: () => void;
  onCreated: (teamId: string) => void;
}) {
  const projects = useUI((s) => s.projects);
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(initialProjectId);
  const [leadAdapter, setLeadAdapter] = useState("");
  const [approvalMode, setApprovalMode] = useState<"autonomous" | "gated">("autonomous");
  const [members, setMembers] = useState<MemberDraft[]>([]);
  const [busy, setBusy] = useState(false);

  const hireRoles = roles.filter((r) => r.name !== "lead" && r.enabled);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setProjectId(isUnbound(initialProjectId) ? "" : initialProjectId);
    setApprovalMode("autonomous");
    setMembers([]);
    setBusy(false);
    let cancelled = false;
    void DefaultAdapterID()
      .then((id) => {
        if (cancelled) return;
        const chosen = id && adapters.some((a) => a.id === id) ? id : adapters[0]?.id || "";
        setLeadAdapter(chosen);
      })
      .catch(() => {
        if (!cancelled) setLeadAdapter(adapters[0]?.id || "");
      });
    return () => {
      cancelled = true;
    };
  }, [open, initialProjectId, adapters]);

  const addMember = () => {
    const defaultRole = hireRoles[0];
    const others = adapters.filter((a) => a.id !== leadAdapter);
    const defaultAdapter = others[0]?.id || adapters[0]?.id || "";
    setMembers((prev) => [
      ...prev,
      {
        key: draftKeySeq++,
        roleId: defaultRole?.id || "",
        role: defaultRole?.name || "member",
        name: defaultRole?.label || "",
        adapterId: defaultAdapter,
      },
    ]);
  };

  const updateMember = (key: number, patch: Partial<MemberDraft>) => {
    setMembers((prev) => prev.map((m) => (m.key === key ? { ...m, ...patch } : m)));
  };

  const removeMember = (key: number) => {
    setMembers((prev) => prev.filter((m) => m.key !== key));
  };

  const submit = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const team = await CreateTeam({
        title: title.trim(),
        projectId: isUnbound(projectId) ? "" : projectId,
        approvalMode,
        lead: { role: "lead", name: "", adapterId: leadAdapter || "" },
        members: members.map((m) => ({
          role: m.role || "member",
          roleId: m.roleId || "",
          name: m.name.trim(),
          adapterId: m.adapterId || "",
        })),
      });
      if (team?.leadSessionId) focusSession(team.leadSessionId);
      onCreated(team?.id || "");
      onClose();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not create team"));
    } finally {
      setBusy(false);
    }
  };

  const adapterOptions =
    adapters.length > 0
      ? adapters.map((a) => ({ value: a.id, label: a.name || a.id }))
      : [{ value: "", label: "Default" }];

  const roleOptions =
    hireRoles.length > 0
      ? hireRoles.map((r) => ({ value: r.id, label: r.label }))
      : [{ value: "", label: "Member" }];

  const projectOptions = [
    { value: "", label: "Home (unbound)" },
    ...projects.map((p) => ({ value: p.id, label: p.name })),
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent size="lg" className="max-h-[min(88vh,640px)] overflow-y-auto" showClose>
        <DialogHeader>
          <DialogTitle>New team</DialogTitle>
          <DialogDescription>
            Coordinate a lead agent and optional specialist members inside a project.
          </DialogDescription>
        </DialogHeader>

        <form
          className="mt-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="grid grid-cols-2 gap-3.5">
            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-muted-foreground">Team name</span>
              <Input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Release squad"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-muted-foreground">Project</span>
              <PillSelect
                className="w-full"
                value={projectId}
                options={projectOptions}
                onChange={setProjectId}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-muted-foreground">Lead agent</span>
              <PillSelect
                className="w-full"
                value={leadAdapter}
                options={adapterOptions}
                onChange={setLeadAdapter}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-muted-foreground">Approval mode</span>
              <PillSelect
                className="w-full"
                value={approvalMode}
                options={[
                  { value: "autonomous", label: "Autonomous" },
                  { value: "gated", label: "Gated checkpoints" },
                ]}
                onChange={(v) => setApprovalMode(v as "autonomous" | "gated")}
              />
            </label>
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-muted-foreground">
                Members ({members.length})
              </span>
              <Button
                type="button"
                variant="ghost"
                size="md"
                className="gap-1.5"
                onClick={addMember}
              >
                <Plus className="size-3.5" />
                Add member
              </Button>
            </div>

            {members.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border/70 px-3.5 py-3 text-[12.5px] text-muted-foreground">
                Starts with a lead session only. Add members to give the team specialized roles.
              </p>
            ) : (
              <div className="space-y-2">
                {members.map((m) => (
                  <div
                    key={m.key}
                    className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2 rounded-lg border border-border/60 bg-muted/20 p-2"
                  >
                    <PillSelect
                      className="w-full"
                      controlSize="sm"
                      value={m.roleId}
                      options={roleOptions}
                      onChange={(rid) => {
                        const hit = hireRoles.find((r) => r.id === rid);
                        updateMember(m.key, {
                          roleId: rid,
                          role: hit?.name || "member",
                          name: hit?.label || m.name,
                        });
                      }}
                    />
                    <PillSelect
                      className="w-full"
                      controlSize="sm"
                      value={m.adapterId}
                      options={adapterOptions}
                      onChange={(aid) => updateMember(m.key, { adapterId: aid })}
                    />
                    <Input
                      controlSize="sm"
                      value={m.name}
                      onChange={(e) => updateMember(m.key, { name: e.target.value })}
                      placeholder="Display name"
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8 text-muted-foreground hover:text-destructive"
                      aria-label="Remove member"
                      onClick={() => removeMember(m.key)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="pt-3">
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim() || busy}>
              {busy ? "Creating…" : "Create team"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
