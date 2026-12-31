import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CreateOrchestrator } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AgentModelPicker, useModelPicker, type AgentPick } from "@/features/agent-choices";
import { hireableRoles } from "./orchestratorApproval";
import { DEFAULT_ROSTER, rosterRoleIds, type OrchestratorRoster } from "./orchestratorRoster";
import { OrchestratorRosterField } from "./OrchestratorRosterField";
import { useOrchestratorRolesOff } from "./useOrchestratorRolesOff";
import { PromptField } from "@/features/prompt";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { focusSession, isUnbound } from "@/lib/sessions";
import { useGitWorktrees } from "@/queries";
import { useUI } from "@/store/ui";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { openOrchestratorView } from "./openOrchestratorView";

export type OrchestratorRoleOpt = { id: string; name: string; label: string; enabled: boolean };

const fieldLabel = "text-xs font-medium text-muted-foreground";

/**
 * New orchestrator from a brief: the lead starts on it and hires from the picked roster.
 * Nothing is created until the brief is sent.
 */
export function OrchestratorEditorDialog({
  open,
  initialProjectId = "",
  adapters,
  defaultAdapterId,
  roles,
  onClose,
  onCreated,
}: {
  open: boolean;
  initialProjectId?: string;
  adapters: AgentAdapter[];
  defaultAdapterId: string;
  roles: OrchestratorRoleOpt[];
  onClose: () => void;
  onCreated: (orchestratorId: string) => void;
}) {
  const projects = useUI((s) => s.projects);
  const [brief, setBrief] = useState("");
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(initialProjectId);
  // The lead's, and its team's unless a role or the lead says otherwise. None
  // follows what the lead's role is set to run on, else the default agent.
  const [picked, setPicked] = useState<AgentPick | null>(null);
  const adapterId = picked?.adapterId ?? "";
  const modelPicker = useModelPicker();
  const [worktree, setWorktree] = useState("");
  const [approvalMode, setApprovalMode] = useState<"autonomous" | "gated">("autonomous");
  const [roster, setRoster] = useState<OrchestratorRoster>(DEFAULT_ROSTER);
  const [busy, setBusy] = useState(false);

  const hireRoles = useMemo(() => hireableRoles(roles), [roles]);
  const roleIds = rosterRoleIds(roster, hireRoles, useOrchestratorRolesOff(projectId, open));

  useEffect(() => {
    if (!open) return;
    setBrief("");
    setTitle("");
    setProjectId(isUnbound(initialProjectId) ? "" : initialProjectId);
    setWorktree("");
    setApprovalMode("autonomous");
    setRoster(DEFAULT_ROSTER);
    setPicked(null);
    setBusy(false);
  }, [open, initialProjectId]);

  const project = projects.find((p) => p.id === projectId);
  const { data: worktrees } = useGitWorktrees(project?.path, open && !!project);
  const linked = (worktrees ?? []).filter((w) => !w.main && !w.bare);

  const ready = brief.trim().length > 0 && hireRoles.length > 0 && !busy;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const orchestrator = await CreateOrchestrator({
        title: title.trim(),
        brief: brief.trim(),
        projectId: isUnbound(projectId) ? "" : projectId,
        cwd: worktree,
        approvalMode,
        roleIds,
        rememberRoles: roster.remember,
        adapterId,
        model: picked?.model ?? "",
        effort: picked?.effort ?? "",
        lead: { role: "lead", name: "", adapterId },
        members: [],
      });
      // The lead's tab opens, then the orchestrator's tab beside it in front.
      if (orchestrator?.leadSessionId) await focusSession(orchestrator.leadSessionId);
      if (orchestrator?.id) openOrchestratorView(orchestrator.id, orchestrator.projectId || "");
      onCreated(orchestrator?.id || "");
      onClose();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not start orchestrator"));
    } finally {
      setBusy(false);
    }
  };

  const projectOptions = [
    { value: "", label: "Home (unbound)" },
    ...projects.map((p) => ({ value: p.id, label: p.name })),
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>New orchestrator</DialogTitle>
          <DialogDescription>The lead reads the brief and hires the team it needs.</DialogDescription>
        </DialogHeader>

        <form className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >

          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <span className={fieldLabel}>Brief</span>
              <PromptField
                autoFocus
                ariaLabel="Brief"
                value={brief}
                onChange={setBrief}
                onSubmit={() => void submit()}
                projectId={isUnbound(projectId) ? undefined : projectId}
                adapterId={adapterId || defaultAdapterId}
                onPickModel={modelPicker.show}
                placeholder="What should the team get done?"
              />
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <label className="block space-y-1.5">
                <span className={fieldLabel}>Project</span>
                <PillSelect
                  className="w-full"
                  value={projectId}
                  options={projectOptions}
                  onChange={(id) => {
                    setProjectId(id);
                    setWorktree("");
                  }}
                />
              </label>
              <label className="block space-y-1.5">
                <span className={fieldLabel}>Name</span>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="From the brief"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <span className={fieldLabel}>Agent</span>
                <AgentModelPicker
                  control={modelPicker.control}
                  look="field"
                  align="start"
                  className="w-full"
                  agents={adapters}
                  value={picked}
                  withDefault
                  onClear={() => setPicked(null)}
                  onChange={setPicked}
                />
              </div>
              <label className="block space-y-1.5">
                <span className={fieldLabel}>Approval</span>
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

            {linked.length > 0 ? (
              <label className="block space-y-1.5">
                <span className={fieldLabel}>Where</span>
                <PillSelect
                  className="w-full"
                  value={worktree}
                  options={[
                    { value: "", label: "Project folder" },
                    ...linked.map((w) => ({ value: w.path, label: w.branch || w.path })),
                  ]}
                  onChange={setWorktree}
                />
              </label>
            ) : null}

            <div className="space-y-2">
              <span className={fieldLabel}>Roster</span>
              {hireRoles.length === 0 ? (
                <p className="text-xs text-muted-foreground">Turn on a role in Settings first.</p>
              ) : (
                <OrchestratorRosterField roles={hireRoles} roleIds={roleIds} value={roster} onChange={setRoster} />
              )}
            </div>

          </DialogBody>

          <DialogFooter>
            <Button size="sm" type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" type="submit" disabled={!ready}>
              {busy ? "Starting…" : "Start orchestrator"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
