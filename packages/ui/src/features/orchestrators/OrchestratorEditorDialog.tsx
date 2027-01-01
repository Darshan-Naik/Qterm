import { useEffect, useMemo, useState } from "react";
import { GitBranch } from "lucide-react";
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
import { FormGrid } from "@/components/form/FormGrid";
import { FormRow } from "@/components/form/FormRow";
import { onSubmitKey } from "@/components/form/submitKey";
import { ApprovalModeField } from "./ApprovalModeField";
import { hireableRoles, type OrchestratorApprovalMode } from "./orchestratorApproval";
import { DEFAULT_ROSTER, rosterRoleIds, type OrchestratorRoster } from "./orchestratorRoster";
import { OrchestratorRosterField } from "./OrchestratorRosterField";
import { useOrchestratorRolesOff } from "./useOrchestratorRolesOff";
import { PromptField } from "@/features/prompt";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { checkoutId } from "@/lib/checkout";
import { focusSession, isUnbound } from "@/lib/sessions";
import { useGitStatus, useGitWorktrees } from "@/queries";
import { useUI } from "@/store/ui";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { openOrchestratorView } from "./openOrchestratorView";

export type OrchestratorRoleOpt = {
  id: string;
  name: string;
  label: string;
  enabled: boolean;
  icon?: string;
  description?: string;
  /** May change files; the others only read them. */
  writes?: boolean;
};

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
  const [approvalMode, setApprovalMode] = useState<OrchestratorApprovalMode>("autonomous");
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
  const { data: git } = useGitStatus(open ? project?.path : undefined);
  const branch = (git as { branch?: string } | undefined)?.branch;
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
    { value: "", label: "Home" },
    ...projects.map((p) => ({ value: p.id, label: p.name })),
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent size="lg" onKeyDown={onSubmitKey(() => void submit())}>
        <DialogHeader>
          <DialogTitle>New orchestrator</DialogTitle>
          <DialogDescription>The lead reads the brief and hires the team it needs.</DialogDescription>
        </DialogHeader>

        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <DialogBody>
            <FormGrid>
              <FormRow label="Brief">
                <PromptField
                  autoFocus
                  ariaLabel="Brief"
                  value={brief}
                  onChange={setBrief}
                  onSubmit={() => void submit()}
                  projectId={isUnbound(projectId) ? undefined : checkoutId(projectId, worktree)}
                  folder={worktree || undefined}
                  adapterId={adapterId || defaultAdapterId}
                  onPickModel={modelPicker.show}
                  placeholder="What needs doing? Describe the outcome, not the steps"
                />
              </FormRow>
              <FormRow label="Name">
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="From the brief"
                  aria-label="Name"
                />
              </FormRow>
              <FormRow label="In">
                <div className="flex items-center gap-2">
                  <PillSelect
                    className="min-w-0 flex-1"
                    value={projectId}
                    options={projectOptions}
                    onChange={(id) => {
                      setProjectId(id);
                      setWorktree("");
                    }}
                  />
                  {linked.length > 0 ? (
                    <PillSelect
                      className="min-w-0 flex-1"
                      value={worktree}
                      options={[
                        { value: "", label: branch ? `Project folder (${branch})` : "Project folder" },
                        ...linked.map((w) => ({ value: w.path, label: w.branch || w.path })),
                      ]}
                      onChange={setWorktree}
                    />
                  ) : branch ? (
                    <span
                      title="The branch the team works on"
                      className="flex min-w-0 max-w-[45%] shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
                    >
                      <GitBranch className="size-3.5 shrink-0" />
                      <span className="truncate">{branch}</span>
                    </span>
                  ) : null}
                </div>
              </FormRow>
              <FormRow label="Agent">
                <AgentModelPicker
                  control={modelPicker.control}
                  look="field"
                  align="start"
                  agents={adapters}
                  value={picked}
                  withDefault
                  onClear={() => setPicked(null)}
                  onChange={setPicked}
                />
              </FormRow>
              <FormRow label="Team">
                <OrchestratorRosterField roles={hireRoles} roleIds={roleIds} value={roster} onChange={setRoster} />
              </FormRow>
              <FormRow label="Involvement" compact>
                <ApprovalModeField value={approvalMode} onChange={setApprovalMode} />
              </FormRow>
            </FormGrid>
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
