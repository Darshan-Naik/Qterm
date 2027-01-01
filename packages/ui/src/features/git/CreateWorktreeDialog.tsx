import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, GitBranch, Loader2, Plus, Search } from "lucide-react";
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
import { DropdownMenuSearch } from "@/components/ui/menu-search";
import { Reveal } from "@/components/ui/reveal";
import { Segmented } from "@/components/ui/segmented";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { CHEVRON_TURN } from "@/lib/motion";
import { createAgentChat, createTerminal } from "@/lib/sessions";
import { fuzzyRank, TEXT_KEYS } from "@/lib/fuzzy";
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
import { WorktreeScriptField as ScriptField } from "./WorktreeScriptField";

type Mode = "new-branch" | "existing";

const MODE_OPTIONS = [
  { value: "new-branch", label: "New branch" },
  { value: "existing", label: "Existing branch" },
] as const;

const DETACHED_LABEL = "HEAD (detached)";

function toDirName(branch: string): string {
  return branch.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "worktree";
}

const Code = ({ children }: { children: string }) => <span className="font-mono text-foreground/80">{children}</span>;
const CurrentMark = () => <span className="ml-auto shrink-0 pl-2 text-micro text-muted-foreground">current</span>;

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
  const branchRef = useRef<HTMLInputElement>(null);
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
        // Never over a name typed while this was read.
        if (!branchRef.current?.value && suggestion.branch) {
          flushSync(() => setBranch(suggestion.branch));
          // Picked, so typing puts another in its place.
          if (document.activeElement === branchRef.current) branchRef.current?.select();
        }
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
    // The project's saved scripts are read once, on opening: saving them on
    // Create must not reset what is being created.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, path]);

  const trimmed = branch.trim();
  const dirName = mode === "new-branch" ? toDirName(normalizeBranchName(trimmed)) : toDirName(existingBranch);
  const canSave =
    !saving &&
    !loading &&
    (mode === "new-branch" ? validBranchName(normalizeBranchName(trimmed)) : existingBranch.length > 0);

  const baseOptions = useMemo(
    () => ({
      local: fuzzyRank(baseQuery, localBranches, { keys: TEXT_KEYS }),
      remote: fuzzyRank(baseQuery, remoteBranches, { keys: TEXT_KEYS }),
    }),
    [localBranches, remoteBranches, baseQuery]
  );
  const filteredCheckoutable = useMemo(
    () => fuzzyRank(existingQuery, checkoutable, { keys: TEXT_KEYS }),
    [checkoutable, existingQuery]
  );

  const extras = asWorktrees(worktreeQuery.data).filter((w) => !w.main && !w.prunable);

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
        setError(res?.stderr || "Couldn’t create worktree");
        return;
      }
      invalidateGit(path);
      invalidateGit(res.path);
      onOpenChange(false);
      const broughtOver = [
        res.copied?.length ? `Copied ${res.copied.join(", ")}` : "",
        res.linked?.length ? `Linked ${res.linked.join(", ")}` : "",
      ].filter(Boolean);
      toast.success(res.branch ? `Worktree ready on ${res.branch}` : "Worktree ready", {
        description: broughtOver.join(" · ") || undefined,
        action: { label: "New session", onClick: () => void createAgentChat(projectId, { cwd: res.path }) },
      });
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

  const scriptsDirty =
    setupScript !== (project?.worktreeSetup ?? "") ||
    cleanupScript !== (project?.worktreeCleanup ?? "") ||
    sharedPaths !== (project?.worktreeShared ?? "");

  return (
    <Dialog open={open} onOpenChange={onOpenChange} dirty={scriptsDirty}>
      <DialogContent
        size="md"
        // Not autoFocus: opened from a menu, that one still holds the focus as the field appears.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          branchRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>New worktree</DialogTitle>
          <DialogDescription>
            A second checkout of {project?.name || "this project"} with its own branch and files.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          <Segmented
            label="Worktree branch mode"
            options={MODE_OPTIONS}
            value={mode}
            onChange={setMode}
            size="md"
            fullWidth
          />

          {mode === "new-branch" ? (
            <div className="mt-4 flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">Branch name</span>
                <Input
                  ref={branchRef}
                  value={branch}
                  onChange={(e) => {
                    setBranch(sanitizeBranchInput(e.target.value));
                    setError("");
                  }}
                  placeholder="e.g. feat/worktrees"
                  disabled={saving}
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
                    className="inline-flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-input/90 bg-background/60 px-3 text-sm shadow-xs transition-[border-color,background-color] duration-150 hover:border-foreground/20 hover:bg-background/80 disabled:opacity-50"
                  >
                    {loading ? (
                      <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                    ) : (
                      <GitBranch className="size-3.5 text-muted-foreground" />
                    )}
                    <span className="truncate font-medium">{base ?? DETACHED_LABEL}</span>
                    {base && base === currentBranch ? <CurrentMark /> : null}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="flex max-h-72 w-[22rem] flex-col overflow-hidden">
                    <DropdownMenuSearch
                      value={baseQuery}
                      onChange={setBaseQuery}
                      placeholder="Search branches…"
                    />
                    <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
                    {baseOptions.local.length + baseOptions.remote.length === 0 ? (
                      <p className="px-2 py-3 text-center text-xs text-muted-foreground">No branches match</p>
                    ) : null}
                    {baseOptions.local.length > 0 ? (
                      <>
                        <DropdownMenuLabel className="text-meta uppercase tracking-wider">
                          Local
                        </DropdownMenuLabel>
                        {baseOptions.local.map((b) => (
                          <DropdownMenuItem key={`l-${b}`} onClick={() => setBase(b)} className="text-xs">
                            {b === base ? <Check className="size-3" /> : <span className="w-3" />}
                            <span className="truncate">{b}</span>
                            {b === currentBranch ? <CurrentMark /> : null}
                          </DropdownMenuItem>
                        ))}
                      </>
                    ) : null}
                    {baseOptions.remote.length > 0 ? (
                      <>
                        {baseOptions.local.length > 0 ? <DropdownMenuSeparator /> : null}
                        <DropdownMenuLabel className="text-meta uppercase tracking-wider">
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
                    </div>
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
                    {filteredCheckoutable.length === 0 ? (
                      <p className="px-2.5 py-2 text-xs text-muted-foreground">No branches match</p>
                    ) : null}
                    {filteredCheckoutable.map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setExistingBranch(b)}
                        className={cn(
                          "flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs",
                          existingBranch === b ? "bg-accent text-accent-foreground" : "hover:bg-hover"
                        )}
                      >
                        <GitBranch className="size-3 text-muted-foreground" />
                        <span className="truncate">{b}</span>
                        {b === currentBranch ? <CurrentMark /> : null}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {inUse.length > 0 ? (
                <span className="text-meta text-muted-foreground">
                  Already checked out: {inUse.join(", ")}
                </span>
              ) : null}
            </div>
          )}

          {dirName ? (
            <p className="mt-3 text-meta leading-relaxed text-muted-foreground">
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
            aria-expanded={scriptsOpen}
            className="mt-3 flex w-full cursor-pointer items-center gap-1.5 text-left text-xs text-muted-foreground hover:text-foreground"
            onClick={() => setScriptsOpen((v) => !v)}
          >
            <ChevronRight className={cn("size-3.5", CHEVRON_TURN, scriptsOpen && "rotate-90")} />
            Setup and cleanup
            <span className="min-w-0 truncate text-muted-foreground/70">
              {[
                setupScript.trim() && "setup script",
                cleanupScript.trim() && "cleanup script",
                sharedPaths.trim() && "shared folders",
              ]
                .filter(Boolean)
                .join(" · ") || "none"}
            </span>
          </button>
          <Reveal open={scriptsOpen} className="mt-2.5 flex flex-col gap-2.5">
            <ScriptField
              label="Setup script"
              hint="Runs in a terminal in every new worktree of this project"
              placeholder="pnpm install"
              rows={3}
              value={setupScript}
              onChange={setSetupScript}
            />
            <ScriptField
              label="Cleanup script"
              hint="Runs before a worktree is removed. If it fails, the worktree is kept"
              placeholder="docker compose down"
              value={cleanupScript}
              onChange={setCleanupScript}
            />
            <ScriptField
              label="Shared folders"
              hint="Linked to the project’s own copy, one per line. Every worktree then uses the same one"
              placeholder="node_modules"
              value={sharedPaths}
              onChange={setSharedPaths}
            />
            <p className="text-meta leading-relaxed text-muted-foreground">
              List ignored files to copy, like <Code>.env</Code>, in <Code>.worktreeinclude</Code>. Scripts can read{" "}
              <Code>$QTERM_ROOT_PATH</Code>, <Code>$QTERM_WORKTREE_PATH</Code> and <Code>$QTERM_WORKTREE_BRANCH</Code>.
            </p>
          </Reveal>

          {error ? <p className="mt-3 text-xs text-destructive">{error}</p> : null}

          {extras.length > 0 ? (
            <div className="mt-3 max-h-36 overflow-auto border-t border-border/60 pt-2">
              <p className="mb-1 text-meta text-muted-foreground">Existing worktrees</p>
              {extras.map((w) => (
                <button
                  key={w.path}
                  type="button"
                  title={w.path}
                  disabled={saving}
                  className="flex w-full min-w-0 cursor-pointer items-center rounded-md px-2 py-1.5 text-left hover:bg-hover disabled:opacity-50"
                  onClick={() => void openExisting(w.path)}
                >
                  <span className="min-w-0 truncate text-sm">{w.branch || "HEAD"}</span>
                </button>
              ))}
            </div>
          ) : null}
        </DialogBody>

        <DialogFooter>
          <Button size="sm" type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" type="button" disabled={!canSave} onClick={() => void create()}>
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
