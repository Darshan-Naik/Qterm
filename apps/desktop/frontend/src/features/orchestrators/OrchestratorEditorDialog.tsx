import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { CreateOrchestrator, DefaultAdapterID } from "../../../wailsjs/go/main/App";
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
import { AgentChoiceFields, type AgentChoices } from "@/features/agent-choices";
import { ProviderPicker } from "@/features/provider-picker";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { focusSession, isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import type { AgentCLIOption } from "./adapterLabels";
import { openOrchestratorView } from "./openOrchestratorView";

export type OrchestratorRoleOpt = { id: string; name: string; label: string; enabled: boolean };

const fieldLabel = "text-[12px] font-medium text-muted-foreground";

/**
 * New orchestrator from a brief: the lead starts on it and hires from the picked roster.
 * Nothing is created until the brief is sent.
 */
export function OrchestratorEditorDialog({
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
  roles: OrchestratorRoleOpt[];
  onClose: () => void;
  onCreated: (orchestratorId: string) => void;
}) {
  const projects = useUI((s) => s.projects);
  const [brief, setBrief] = useState("");
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(initialProjectId);
  const [adapterId, setAdapterId] = useState("");
  const [defaultAdapterId, setDefaultAdapterId] = useState("");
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
    setApprovalMode("autonomous");
    setChoices({ model: "", effort: "" });
    setBusy(false);
    let cancelled = false;
    void DefaultAdapterID()
      .then((id) => {
        if (cancelled) return;
        setDefaultAdapterId(id || "");
        setAdapterId(id && adapters.some((a) => a.id === id) ? id : adapters[0]?.id || "");
      })
      .catch(() => {
        if (!cancelled) setAdapterId(adapters[0]?.id || "");
      });
    return () => {
      cancelled = true;
    };
  }, [open, initialProjectId, adapters]);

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

  const ready = brief.trim().length > 0 && roster.size > 0 && !busy;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const orchestrator = await CreateOrchestrator({
        title: title.trim(),
        brief: brief.trim(),
        projectId: isUnbound(projectId) ? "" : projectId,
        approvalMode,
        roleIds: hireRoles.filter((r) => roster.has(r.id)).map((r) => r.id),
        adapterId,
        model: choices.model,
        effort: choices.effort,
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

  const providerOptions = useMemo(() => adapters.map((a) => ({ id: a.id, name: a.name || a.id })), [adapters]);

  const projectOptions = [
    { value: "", label: "Home (unbound)" },
    ...projects.map((p) => ({ value: p.id, label: p.name })),
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent size="lg" className="max-h-[min(88vh,680px)] overflow-y-auto" showClose>
        <DialogHeader>
          <DialogTitle>New orchestrator</DialogTitle>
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
                onChange={setProjectId}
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
              <span className={cn(fieldLabel, "block")}>Agent</span>
              <ProviderPicker
                providers={providerOptions}
                value={adapterId}
                onChange={(id) => {
                  setAdapterId(id);
                  setChoices({ model: "", effort: "" });
                }}
                defaultOption={adapters.length === 0 ? { label: "Default" } : undefined}
                defaultProviderId={defaultAdapterId}
                showManageLink={false}
                size="field"
                className="w-full"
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
              {busy ? "Starting…" : "Start orchestrator"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
