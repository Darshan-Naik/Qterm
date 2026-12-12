import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, GitBranch, Loader2, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { createAgentChat, createTerminal } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { invalidateGit, useGitWorktrees } from "@/queries";
import { uiStore, useUI } from "@/store/ui";
import {
  GitCreateWorktree,
  ListGitBranchSet,
  SuggestGitWorktree,
  UpdateProjectWorktreePrefs,
  WriteSession,
} from "../../../wailsjs/go/main/App";
import { normalizeBranchName, sanitizeBranchInput, validBranchName } from "./branchName";
import { asWorktrees } from "./types";

type Mode = "new-branch" | "existing";

const DETACHED_LABEL = "HEAD (detached)";

function toDirName(branch: string): string {
  return branch.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "worktree";
}

function rank(query: string, items: string[]): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items
    .map((item) => {
      const lower = item.toLowerCase();
      const idx = lower.indexOf(q);
      const score = idx < 0 ? -1 : idx === 0 ? 0 : idx;
      return { item, score };
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => a.score - b.score || a.item.localeCompare(b.item))
    .map((x) => x.item);
}

export function CreateWorktreeDialog({
  open,
  onOpenChange,
  projectId,
  path,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  path: string;
}) {
  const project = useUI((s) => s.projects.find((p) => p.id === projectId));
  const worktreeQuery = useGitWorktrees(path, open);
  const [mode, setMode] = useState<Mode>("new-branch");
  const [branch, setBranch] = useState("");
  const [base, setBase] = useState<string | null>(null);
  const [currentBranch, setCurrentBranch] = useState<string | null>(null);
  const [existingBranch, setExistingBranch] = useState("");
  const [localBranches, setLocalBranches] = useState<string[]>([]);
  const [remoteBranches, setRemoteBranches] = useState<string[]>([]);
  const [checkoutable, setCheckoutable] = useState<string[]>([]);
  const [inUse, setInUse] = useState<string[]>([]);
  const [baseOpen, setBaseOpen] = useState(false);
  const [baseQuery, setBaseQuery] = useState("");
  const [existingQuery, setExistingQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [scriptsOpen, setScriptsOpen] = useState(false);
  const [setupScript, setSetupScript] = useState("");
  const [cleanupScript, setCleanupScript] = useState("");
  const [sharedPaths, setSharedPaths] = useState("");

  useEffect(() => {
    if (!open) {
      setError("");
      setSaving(false);
      return;
    }
    setMode("new-branch");
    setBranch("");
    setExistingBranch("");
    setBaseOpen(false);
    setBaseQuery("");
    setExistingQuery("");
    setScriptsOpen(false);
    setSetupScript(project?.worktreeSetup ?? "");
    setCleanupScript(project?.worktreeCleanup ?? "");
    setSharedPaths(project?.worktreeShared ?? "");
    setLoading(true);
    let alive = true;
    void (async () => {
      const [suggestion, branches] = await Promise.all([
        SuggestGitWorktree(path).catch(() => null),
        ListGitBranchSet(path).catch(() => null),
      ]);
      if (!alive) return;
      setLocalBranches(branches?.local ?? []);
      setRemoteBranches(branches?.remote ?? []);
      setCurrentBranch(branches?.current ?? null);
      if (suggestion) {
        setBranch(suggestion.branch || "");
        setBase(suggestion.baseBranch || null);
        setInUse(suggestion.unavailableBranches || []);
        const blocked = new Set(suggestion.unavailableBranches || []);
        setCheckoutable((branches?.local ?? []).filter((b) => !blocked.has(b)));
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [open, path, project?.worktreeSetup, project?.worktreeCleanup, project?.worktreeShared]);

  const trimmed = branch.trim();
  const dirName = mode === "new-branch" ? toDirName(normalizeBranchName(trimmed)) : toDirName(existingBranch);
  const canSave =
    !saving &&
    !loading &&
    (mode === "new-branch" ? validBranchName(normalizeBranchName(trimmed)) : existingBranch.length > 0);

  const baseOptions = useMemo(
    () => ({
      local: rank(baseQuery, localBranches),
      remote: rank(baseQuery, remoteBranches),
    }),
    [localBranches, remoteBranches, baseQuery]
  );
  const filteredCheckoutable = useMemo(
    () => rank(existingQuery, checkoutable),
    [checkoutable, existingQuery]
  );

  const extras = asWorktrees(worktreeQuery.data).filter((w) => !w.main);

  const openExisting = async (cwd: string) => {
    onOpenChange(false);
    await createAgentChat(projectId, { cwd });
  };

  const create = async () => {
    if (!canSave) return;
    setSaving(true);
    setError("");
    try {
      const setup = setupScript;
      const cleanup = cleanupScript;
      const shared = sharedPaths;
      if (
        project &&
        (setup !== (project.worktreeSetup ?? "") ||
          cleanup !== (project.worktreeCleanup ?? "") ||
          shared !== (project.worktreeShared ?? ""))
      ) {
        await UpdateProjectWorktreePrefs(projectId, setup, cleanup, shared);
        uiStore.set({
          projects: uiStore.get().projects.map((p) =>
            p.id === projectId
              ? { ...p, worktreeSetup: setup, worktreeCleanup: cleanup, worktreeShared: shared }
              : p
          ),
        });
      }

      const opts =
        mode === "new-branch"
          ? {
              path: `.worktree/${dirName}`,
              newBranch: normalizeBranchName(trimmed),
              commitish: base || "",
              detach: false,
              force: false,
              shared,
              setupScript: setup,
            }
          : {
              path: `.worktree/${toDirName(existingBranch)}`,
              newBranch: "",
              commitish: existingBranch,
              detach: false,
              force: false,
              shared,
              setupScript: setup,
            };

      const res = await GitCreateWorktree(path, opts);
      if (!res?.ok || !res.path) {
        setError(res?.stderr || "Could not create worktree");
        return;
      }
      invalidateGit(path);
      invalidateGit(res.path);
      onOpenChange(false);
      const createdBranch =
        mode === "new-branch" ? normalizeBranchName(trimmed) : existingBranch;
      toast.success(createdBranch ? `Worktree ready on ${createdBranch}` : "Worktree ready");
      // Only open a terminal when the project configured a setup script that
      // needs a shell to run and show its output.
      if (res.setupCommand) {
        const session = await createTerminal(projectId, "Worktree setup", res.path);
        if (session?.id) {
          void WriteSession(session.id, `${res.setupCommand}\n`);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(88vh,640px)] max-w-[26rem] overflow-y-auto p-4" showClose>
        <DialogHeader>
          <DialogTitle>New worktree</DialogTitle>
          <DialogDescription>
            A second checkout of {project?.name || "this project"} with its own branch and files.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-3 flex gap-1 rounded-lg bg-muted/50 p-1">
          {(
            [
              ["new-branch", "New branch"],
              ["existing", "Existing branch"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setMode(value)}
              className={cn(
                "flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                mode === value
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === "new-branch" ? (
          <div className="mt-3 flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Branch name</span>
              <input
                value={branch}
                onChange={(e) => {
                  setBranch(sanitizeBranchInput(e.target.value));
                  setError("");
                }}
                placeholder="e.g. feat/worktrees"
                disabled={saving || loading}
                className="h-8 rounded-md bg-secondary/70 px-2.5 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/30"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void create();
                  }
                }}
              />
            </label>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Start from</span>
              <DropdownMenu open={baseOpen} onOpenChange={setBaseOpen}>
                <DropdownMenuTrigger
                  disabled={loading || saving}
                  className="inline-flex h-8 w-full items-center gap-2 rounded-md border border-input bg-transparent px-3 text-xs hover:bg-accent/50 disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                  ) : (
                    <GitBranch className="size-3.5 text-muted-foreground" />
                  )}
                  <span className="truncate font-medium">{base ?? DETACHED_LABEL}</span>
                  {base && base === currentBranch ? (
                    <span className="ml-auto text-[10px] text-muted-foreground">current</span>
                  ) : null}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="max-h-72 w-[22rem] overflow-auto">
                  <div
                    className="flex items-center gap-1.5 px-2 py-1.5"
                    onPointerDown={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <Search className="size-3.5 text-muted-foreground" />
                    <input
                      autoFocus
                      value={baseQuery}
                      onChange={(e) => setBaseQuery(e.target.value)}
                      placeholder="Search branches…"
                      className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                    />
                  </div>
                  <DropdownMenuSeparator />
                  {baseOptions.local.length > 0 ? (
                    <>
                      <DropdownMenuLabel className="text-[10px] uppercase tracking-wider">
                        Local
                      </DropdownMenuLabel>
                      {baseOptions.local.map((b) => (
                        <DropdownMenuItem key={`l-${b}`} onClick={() => setBase(b)} className="text-xs">
                          {b === base ? <Check className="size-3" /> : <span className="w-3" />}
                          <span className="truncate">{b}</span>
                        </DropdownMenuItem>
                      ))}
                    </>
                  ) : null}
                  {baseOptions.remote.length > 0 ? (
                    <>
                      {baseOptions.local.length > 0 ? <DropdownMenuSeparator /> : null}
                      <DropdownMenuLabel className="text-[10px] uppercase tracking-wider">
                        Remote
                      </DropdownMenuLabel>
                      {baseOptions.remote.map((b) => (
                        <DropdownMenuItem key={`r-${b}`} onClick={() => setBase(b)} className="text-xs">
                          {b === base ? <Check className="size-3" /> : <span className="w-3" />}
                          <span className="truncate">{b}</span>
                        </DropdownMenuItem>
                      ))}
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Check out branch</span>
            {loading ? (
              <span className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" /> Reading branches…
              </span>
            ) : checkoutable.length === 0 ? (
              <span className="py-2 text-xs text-muted-foreground">
                No branches available. Every local branch is already checked out in a worktree.
              </span>
            ) : (
              <>
                {checkoutable.length > 7 ? (
                  <div className="flex items-center gap-1.5 rounded-md border border-input px-2.5 py-1.5">
                    <Search className="size-3.5 text-muted-foreground" />
                    <input
                      value={existingQuery}
                      onChange={(e) => setExistingQuery(e.target.value)}
                      placeholder="Search branches…"
                      className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                    />
                  </div>
                ) : null}
                <div className="max-h-44 overflow-y-auto rounded-md border border-border/60">
                  {filteredCheckoutable.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setExistingBranch(b)}
                      className={cn(
                        "flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs",
                        existingBranch === b ? "bg-accent text-accent-foreground" : "hover:bg-muted/60"
                      )}
                    >
                      <GitBranch className="size-3 text-muted-foreground" />
                      <span className="truncate">{b}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {inUse.length > 0 ? (
              <span className="text-[10.5px] text-muted-foreground">
                Already checked out: {inUse.join(", ")}
              </span>
            ) : null}
          </div>
        )}

        {dirName ? (
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            Creates under <span className="font-mono text-foreground/80">.worktree/{dirName}</span>
            {mode === "new-branch" && base ? (
              <>
                {" "}
                from <span className="font-mono text-foreground/80">{base}</span>
              </>
            ) : null}
            .
          </p>
        ) : null}

        <button
          type="button"
          className="mt-2 flex w-full items-center gap-1 text-left text-[11px] text-muted-foreground hover:text-foreground"
          onClick={() => setScriptsOpen((v) => !v)}
        >
          <ChevronRight className={cn("size-3 transition-transform", scriptsOpen && "rotate-90")} />
          Setup, cleanup, and shared paths
        </button>
        {scriptsOpen ? (
          <div className="mt-2 flex flex-col gap-2">
            <textarea
              value={setupScript}
              onChange={(e) => setSetupScript(e.target.value)}
              placeholder="Setup script (runs in the new worktree)"
              rows={3}
              className="w-full resize-y rounded-md border border-input bg-transparent p-2 font-mono text-[11px] leading-5 outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            <textarea
              value={cleanupScript}
              onChange={(e) => setCleanupScript(e.target.value)}
              placeholder="Cleanup script (before remove)"
              rows={2}
              className="w-full resize-y rounded-md border border-input bg-transparent p-2 font-mono text-[11px] leading-5 outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            <textarea
              value={sharedPaths}
              onChange={(e) => setSharedPaths(e.target.value)}
              placeholder={"Shared paths (one per line)\ne.g. node_modules"}
              rows={2}
              className="w-full resize-y rounded-md border border-input bg-transparent p-2 font-mono text-[11px] leading-5 outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
        ) : null}

        {error ? <p className="mt-2 text-[11px] text-destructive">{error}</p> : null}

        <div className="mt-3 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" size="sm" disabled={!canSave} onClick={() => void create()}>
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
            Create
          </Button>
        </div>

        {extras.length > 0 ? (
          <div className="mt-3 max-h-36 overflow-auto border-t border-border/60 pt-2">
            <p className="mb-1 text-[11px] text-muted-foreground">Existing worktrees</p>
            {extras.map((w) => (
              <button
                key={w.path}
                type="button"
                title={w.path}
                disabled={saving}
                className="flex w-full min-w-0 cursor-pointer items-center rounded-md px-2 py-1.5 text-left hover:bg-accent disabled:opacity-50"
                onClick={() => void openExisting(w.path)}
              >
                <span className="min-w-0 truncate text-[13px]">{w.branch || "HEAD"}</span>
              </button>
            ))}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
