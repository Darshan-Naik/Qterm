import { useCallback, useEffect, useState } from "react";
import { Call } from "@wailsio/runtime";
import {
  Binoculars,
  Bug,
  ClipboardList,
  Compass,
  Database,
  DraftingCompass,
  FlaskConical,
  Gauge,
  Globe,
  Hammer,
  Layers,
  Lock,
  Microscope,
  PenTool,
  Plus,
  Rocket,
  Scale,
  ScrollText,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { ListOrchestratorRoles, ResetOrchestratorRole } from "../../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { confirm } from "@/lib/confirm";
import { providerLabel } from "@/lib/providers";
import { cn } from "@/lib/utils";
import type { AgentPick } from "@/features/agent-choices";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { PageTitle } from "../ui/PageTitle";
import { SettingCard } from "../ui/SettingCard";
import { SectionLabel } from "../ui/SectionLabel";
import { RoleAgentsField } from "./RoleAgentsField";

type Role = {
  id: string;
  name: string;
  label: string;
  icon?: string;
  description: string;
  systemPrompt: string;
  writes: boolean;
  requiredSkills?: string[];
  resources?: string[];
  agents?: AgentPick[];
  builtIn?: boolean;
  enabled: boolean;
};

const ROLE_ICONS: Record<string, LucideIcon> = {
  compass: Compass,
  clipboard: ClipboardList,
  drafting: DraftingCompass,
  layers: Layers,
  hammer: Hammer,
  wrench: Wrench,
  terminal: Terminal,
  pen: PenTool,
  binoculars: Binoculars,
  microscope: Microscope,
  scale: Scale,
  flask: FlaskConical,
  bug: Bug,
  gauge: Gauge,
  lock: Lock,
  database: Database,
  globe: Globe,
  scroll: ScrollText,
  rocket: Rocket,
  sparkles: Sparkles,
};

const ROLE_ICON_KEYS = Object.keys(ROLE_ICONS);

const DEFAULT_ICON_BY_NAME: Record<string, string> = {
  lead: "compass",
  orchestrator: "compass",
  planner: "clipboard",
  architect: "drafting",
  builder: "hammer",
  reviewer: "binoculars",
  tester: "flask",
};

function resolveRoleIconKey(role: { name?: string; icon?: string }): string {
  if (role.icon && ROLE_ICONS[role.icon]) return role.icon;
  return (role.name && DEFAULT_ICON_BY_NAME[role.name]) || "sparkles";
}

function RoleIcon({ role, className }: { role: { name?: string; icon?: string }; className?: string }) {
  const Icon = ROLE_ICONS[resolveRoleIconKey(role)] ?? Sparkles;
  return <Icon className={className} />;
}

function slugifyHireId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseListInput(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function formatListInput(items?: string[] | null): string {
  return Array.isArray(items) ? items.join(", ") : "";
}

function blankCustomRole(): Role {
  return {
    id: "",
    name: "",
    label: "",
    icon: "sparkles",
    description: "",
    systemPrompt: "",
    writes: false,
    requiredSkills: [],
    resources: [],
    builtIn: false,
    enabled: true,
  };
}

const FIELD =
  "w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm outline-none focus-ring";

/** Global team roles library: enable, create custom roles, edit prompts, reset built-ins. */
export function OrchestratorsPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [editing, setEditing] = useState<Role | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [hireIdTouched, setHireIdTouched] = useState(false);
  const [draft, setDraft] = useState<Role | null>(null);
  const [skillsText, setSkillsText] = useState("");
  const [resourcesText, setResourcesText] = useState("");
  const [busy, setBusy] = useState(false);
  const { adapters: agents } = useInstalledAdapters(true, "crew");

  const refresh = useCallback(() => {
    void ListOrchestratorRoles()
      .then((list) => setRoles(((list as Role[]) || []).slice()))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const closeEditor = () => {
    setEditing(null);
    setDraft(null);
    setIsCreating(false);
    setHireIdTouched(false);
  };

  const openEdit = (role: Role) => {
    setIsCreating(false);
    setHireIdTouched(true);
    setEditing(role);
    setDraft({
      ...role,
      icon: resolveRoleIconKey(role),
      requiredSkills: role.requiredSkills ?? [],
      resources: role.resources ?? [],
    });
    setSkillsText(formatListInput(role.requiredSkills));
    setResourcesText(formatListInput(role.resources));
  };

  const openCreate = () => {
    const fresh = blankCustomRole();
    setIsCreating(true);
    setHireIdTouched(false);
    setEditing(fresh);
    setDraft(fresh);
    setSkillsText("");
    setResourcesText("");
  };

  const toggle = async (role: Role, enabled: boolean) => {
    if (role.name === "lead") return;
    try {
      await Call.ByName("main.App.SaveCustomOrchestratorRole", { ...role, enabled });
      refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not update role"));
    }
  };

  const save = async () => {
    if (!draft || busy) return;
    const label = draft.label.trim();
    const hireId = draft.builtIn ? draft.name : slugifyHireId(draft.name || label);
    if (!label || !hireId) {
      toast.error("Role needs a label and hire ID");
      return;
    }
    setBusy(true);
    try {
      const payload: Role = {
        ...draft,
        name: hireId,
        label,
        icon: resolveRoleIconKey(draft),
        requiredSkills: parseListInput(skillsText),
        resources: parseListInput(resourcesText),
      };
      await Call.ByName("main.App.SaveCustomOrchestratorRole", payload);
      toast.success(isCreating ? "Custom role created" : "Role saved");
      closeEditor();
      refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not save role"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (role: Role) => {
    if (role.builtIn || !role.id || busy) return;
    const ok = await confirm({
      title: `Delete “${role.label || role.name}”?`,
      description: "This custom role will be removed from the library.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await Call.ByName("main.App.DeleteOrchestratorRole", role.id);
      toast.success("Role deleted");
      if (editing?.id === role.id) closeEditor();
      refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not delete role"));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!editing?.builtIn || busy) return;
    setBusy(true);
    try {
      const restored = (await ResetOrchestratorRole(editing.id)) as Role;
      setDraft({
        ...restored,
        icon: resolveRoleIconKey(restored),
        enabled: draft?.enabled ?? restored.enabled,
      });
      setSkillsText(formatListInput(restored.requiredSkills));
      setResourcesText(formatListInput(restored.resources));
      toast.success("Role reset to default");
      refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not reset role"));
    } finally {
      setBusy(false);
    }
  };

  const canSave = Boolean(
    draft?.label.trim() && (draft.builtIn ? draft.name.trim() : slugifyHireId(draft.name || draft.label))
  );

  return (
    <div className="space-y-6">
      <PageTitle>Orchestrators</PageTitle>
      <p className="mb-6 text-sm leading-snug text-muted-foreground">
        Roles the lead can hire. Disable ones you do not use; add custom roles or edit prompts.
      </p>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <SectionLabel>Roles library</SectionLabel>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 text-xs"
            disabled={busy}
            onClick={openCreate}
          >
            <Plus className="size-3.5" />
            Add custom role
          </Button>
        </div>
        <SettingCard>
          <div className="divide-y divide-border/60">
            {roles.map((role) => {
              const isLead = role.name === "lead" || role.id === "builtin-lead";
              const skillCount = role.requiredSkills?.length ?? 0;
              const resourceCount = role.resources?.length ?? 0;
              return (
                <div key={role.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary/60 text-muted-foreground">
                    <RoleIcon role={role} className="size-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{role.label}</span>
                      <code className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-micro text-muted-foreground">
                        {role.name}
                      </code>
                      <span className="text-meta uppercase tracking-wide text-muted-foreground">
                        {role.writes ? "Writes" : "Read-only"}
                      </span>
                      {!role.builtIn ? (
                        <span className="rounded bg-primary/10 px-1.5 py-0.5 text-micro font-medium text-primary">
                          Custom
                        </span>
                      ) : null}
                      {role.agents?.length ? (
                        <span className="text-micro text-muted-foreground">
                          {role.agents.map((a) => providerLabel(a.adapterId)).join(", then ")}
                        </span>
                      ) : null}
                      {skillCount > 0 ? (
                        <span className="text-micro text-muted-foreground">
                          {skillCount} skill{skillCount === 1 ? "" : "s"}
                        </span>
                      ) : null}
                      {resourceCount > 0 ? (
                        <span className="text-micro text-muted-foreground">
                          {resourceCount} resource{resourceCount === 1 ? "" : "s"}
                        </span>
                      ) : null}
                    </div>
                    {role.description ? (
                      <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                        {role.description}
                      </p>
                    ) : null}
                    <div className="mt-1.5 flex items-center gap-3">
                      <button
                        type="button"
                        className="cursor-pointer text-meta text-muted-foreground hover:text-foreground"
                        onClick={() => openEdit(role)}
                      >
                        Edit
                      </button>
                      {!role.builtIn ? (
                        <button
                          type="button"
                          className="cursor-pointer text-meta text-destructive/80 hover:text-destructive"
                          disabled={busy}
                          onClick={() => void remove(role)}
                        >
                          Delete
                        </button>
                      ) : null}
                    </div>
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
          if (!next) closeEditor();
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {isCreating ? "Add custom role" : draft?.label || "Role"}
            </DialogTitle>
            <DialogDescription>
              Prompt text, skills, and resources are delivered when a member is hired under this role.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {draft ? (
              <div className="mt-3 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-meta text-muted-foreground">Label</span>
                    <input
                      className={FIELD}
                      placeholder="Security Auditor"
                      value={draft.label}
                      onChange={(e) => {
                        const nextLabel = e.target.value;
                        setDraft((cur) => {
                          if (!cur) return cur;
                          return {
                            ...cur,
                            label: nextLabel,
                            name:
                              !cur.builtIn && isCreating && !hireIdTouched
                                ? slugifyHireId(nextLabel)
                                : cur.name,
                          };
                        });
                      }}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-meta text-muted-foreground">Hire ID</span>
                    <input
                      className={`${FIELD} font-mono disabled:opacity-60`}
                      placeholder="security-auditor"
                      value={draft.name}
                      disabled={Boolean(draft.builtIn)}
                      onChange={(e) => {
                        setHireIdTouched(true);
                        setDraft({ ...draft, name: e.target.value });
                      }}
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-meta text-muted-foreground">Icon</span>
                  <div className="grid grid-cols-10 gap-1 rounded-md border border-input bg-background p-1.5">
                    {ROLE_ICON_KEYS.map((key) => {
                      const Icon = ROLE_ICONS[key];
                      const active = resolveRoleIconKey(draft) === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-label={key}
                          aria-pressed={active}
                          title={key}
                          onClick={() => setDraft({ ...draft, icon: key })}
                          className={cn(
                            "flex size-7 cursor-pointer items-center justify-center rounded-md border transition-colors",
                            active
                              ? "border-primary/60 bg-primary/15 text-foreground"
                              : "border-transparent text-muted-foreground hover:bg-hover hover:text-foreground",
                          )}
                        >
                          <Icon className="size-3.5" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <RoleAgentsField
                  value={draft.agents ?? []}
                  agents={agents}
                  isLead={draft.name === "lead"}
                  onChange={(next) => setDraft({ ...draft, agents: next })}
                />

                <label className="block space-y-1">
                  <span className="text-meta text-muted-foreground">When to hire</span>
                  <textarea
                    className={`${FIELD} min-h-[60px] resize-y`}
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    rows={2}
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-meta text-muted-foreground">System prompt</span>
                  <textarea
                    className={`${FIELD} min-h-[140px] resize-y font-mono text-xs leading-relaxed`}
                    value={draft.systemPrompt}
                    onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })}
                    rows={8}
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-meta text-muted-foreground">Skills it must invoke</span>
                    <input
                      className={`${FIELD} font-mono text-xs`}
                      placeholder="typescript, testing"
                      value={skillsText}
                      onChange={(e) => setSkillsText(e.target.value)}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-meta text-muted-foreground">Resources to read first</span>
                    <input
                      className={`${FIELD} font-mono text-xs`}
                      placeholder="docs/architecture.md, README.md"
                      value={resourcesText}
                      onChange={(e) => setResourcesText(e.target.value)}
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-md border border-input bg-background px-3 py-2">
                  <span className="text-xs text-foreground">May edit files</span>
                  <Switch
                    checked={draft.writes}
                    aria-label="May edit files"
                    onCheckedChange={(on) => setDraft({ ...draft, writes: on })}
                  />
                </div>
              </div>
            ) : null}
          </DialogBody>
          <DialogFooter>
            {editing?.builtIn ? (
              <Button size="sm" variant="ghost" className="mr-auto" disabled={busy} onClick={() => void reset()}>
                Reset
              </Button>
            ) : !isCreating && editing?.id ? (
              <Button
                size="sm"
                variant="ghost"
                className="mr-auto gap-1.5 text-destructive hover:text-destructive"
                disabled={busy}
                onClick={() => void remove(editing)}
              >
                <Trash2 className="size-3.5" />
                Delete
              </Button>
            ) : (
              <span className="mr-auto" />
            )}
            <Button size="sm" variant="ghost" onClick={closeEditor} disabled={busy}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={busy || !canSave}>
              {isCreating ? "Create" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
