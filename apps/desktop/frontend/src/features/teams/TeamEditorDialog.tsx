import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { CreateTeam } from "../../../wailsjs/go/main/App";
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
import { Textarea } from "@/components/ui/textarea";
import { ProviderPicker } from "@/components/agent/ProviderPicker";
import { AgentChoiceFields, type AgentChoices } from "@/features/agent-choices";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { focusSession, isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useGitWorktrees } from "@/queries";
import { useUI } from "@/store/ui";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { openTeamView } from "./openTeamView";

export type TeamRoleOpt = { id: string; name: string; label: string; enabled: boolean };

const fieldLabel = "text-[12px] font-medium text-muted-foreground";

/**
 * New team from a brief: the lead starts on it and hires from the picked roster.
 * Nothing is created until the brief is sent.
 */
export function TeamEditorDialog({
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
  roles: TeamRoleOpt[];
  onClose: () => void;
  onCreated: (teamId: string) => void;
}) {
  const projects = useUI((s) => s.projects);
  const [brief, setBrief] = useState("");
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(initialProjectId);
  const [pickedAdapterId, setAdapterId] = useState("");
  const adapterId = pickedAdapterId || defaultAdapterId;
  const [worktree, setWorktree] = useState("");
  const [choices, setChoices] = useState<AgentChoices>({ model: "", effort: "" });
  const [approvalMode, setApprovalMode] = useState<"autonomous" | "gated">("autonomous");
  const [roster, setRoster] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const hireRoles = useMemo(() => roles.filter((r) => r.name !== "lead" && r.enabled), [roles]);

  useEffect(() => {
    if (!open) return;
    setBrief("");
    setTitle("");
    setProjectId(isUnbound(initialProjectId) ? "" : initialProjectId);
    setWorktree("");
    setApprovalMode("autonomous");
    setChoices({ model: "", effort: "" });
    setAdapterId("");
    setBusy(false);
  }, [open, initialProjectId]);

  // Every enabled role starts on the roster; reopening resets it.
  useEffect(() => {
    if (open) setRoster(new Set(hireRoles.map((r) => r.id)));
  }, [open, hireRoles]);

  const toggleRole = (id: string) => {
    setRoster((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const project = projects.find((p) => p.id === projectId);
  const { data: worktrees } = useGitWorktrees(project?.path, open && !!project);
  const linked = (worktrees ?? []).filter((w) => !w.main && !w.bare);

  const ready = brief.trim().length > 0 && roster.size > 0 && !busy;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const team = await CreateTeam({
        title: title.trim(),
        brief: brief.trim(),
        projectId: isUnbound(projectId) ? "" : projectId,
        cwd: worktree,
        approvalMode,
        roleIds: hireRoles.filter((r) => roster.has(r.id)).map((r) => r.id),
        adapterId,
        model: choices.model,
        effort: choices.effort,
        lead: { role: "lead", name: "", adapterId },
        members: [],
      });
      // The lead's tab opens, then the team's tab beside it in front.
      if (team?.leadSessionId) await focusSession(team.leadSessionId);
      if (team?.id) openTeamView(team.id, team.projectId || "");
      onCreated(team?.id || "");
      onClose();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not start team"));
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
      <DialogContent size="lg" className="max-h-[min(88vh,680px)] overflow-y-auto" showClose>
        <DialogHeader>
          <DialogTitle>New team</DialogTitle>
          <DialogDescription>The lead reads the brief and hires the team it needs.</DialogDescription>
        </DialogHeader>

        <form
          className="mt-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className="block space-y-1.5">
            <span className={fieldLabel}>Brief</span>
            <Textarea
              autoFocus
              rows={5}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void submit();
                }
              }}
              placeholder="What should the team get done?"
            />
          </label>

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
              <ProviderPicker
                className="h-9 w-full"
                providers={adapters}
                value={adapterId}
                defaultId={defaultAdapterId}
                onChange={(id) => {
                  setAdapterId(id);
                  setChoices({ model: "", effort: "" });
                }}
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

          <AgentChoiceFields
            adapterId={adapterId}
            value={choices}
            onChange={setChoices}
            enabled={open}
          />

          <div className="space-y-2">
            <span className={fieldLabel}>Roster</span>
            {hireRoles.length === 0 ? (
              <p className="text-[12px] text-muted-foreground">Turn on a role in Settings first.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {hireRoles.map((r) => {
                  const on = roster.has(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={on}
                      className={cn(
                        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] transition-colors",
                        on
                          ? "border-primary/40 bg-primary/10 text-foreground"
                          : "border-border/70 text-muted-foreground hover:text-foreground"
                      )}
                      onClick={() => toggleRole(r.id)}
                    >
                      {on ? <Check className="size-3" /> : null}
                      {r.label || r.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="pt-3">
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready}>
              {busy ? "Starting…" : "Start team"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
