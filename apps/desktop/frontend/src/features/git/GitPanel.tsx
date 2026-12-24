import { useEffect, useRef, useState } from "react";
import { ChevronDown, FolderTree, GitBranch as GitBranchIcon, Loader2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { confirm } from "@/lib/confirm";
import { prompt } from "@/lib/prompt";
import { removeWorktree } from "@/lib/removeWorktree";
import { openDiffViewer } from "@/features/files";
import { openReview } from "@/features/review/openReview";
import { ReviewNotesTray } from "@/features/review/ReviewNotesTray";
import { useLiveFolder } from "@/hooks/useLiveFolder";
import { createAgentChat } from "@/lib/sessions";
import { invalidateGit, useGitBranchSet, useGitSnapshot, useGitStashes, useGitWorktrees } from "@/queries";
import { ProjectDot } from "@/components/project";
import { uiStore, useUI, type GitPanelView } from "@/store/ui";
import {
  GitAbortOperation,
  GitCheckout,
  GitCheckoutRemoteBranch,
  GitCommit,
  GitContinueOperation,
  GitCreateBranch,
  GitDeleteBranch,
  GitDiscardAll,
  GitDiscardPaths,
  GitFetch,
  GitPull,
  GitPush,
  GitPruneWorktrees,
  GitResolveConflict,
  GitStageAll,
  GitStagePaths,
  GitStash,
  GitStashApply,
  GitStashDrop,
  GitStashPop,
  GitUnstageAll,
  GitUnstagePaths,
} from "../../../wailsjs/go/main/App";
import { branchChanged, PullRequestPanel } from "@/features/pull-request";
import { openFileViewer } from "@/features/files";
import { BranchPickerMenu } from "./BranchPickerMenu";
import { GitActionRow } from "./GitActionRow";
import { GitBranchSwitcher } from "./GitBranchSwitcher";
import { GitCommitBox } from "./GitCommitBox";
import { setCommitDraft } from "./commitDraft";
import { ConflictsSection } from "./ConflictsSection";
import { CreateWorktreeDialog } from "./CreateWorktreeDialog";
import { GitEmptyState } from "./GitEmptyState";
import { DevToolProblems } from "@/features/dev-tools";
import { GitFileList } from "./GitFileList";
import { GitGraphView } from "./GitGraphView";
import { GitOverflowMenu } from "./GitOverflowMenu";
import { GitStashList } from "./GitStashList";
import { GitWorktreeList } from "./GitWorktreeList";
import { runGitInTerminal, type GitToolkitScope } from "./gitScope";
import { asSnapshot, asWorktrees, type GitResult } from "./types";

function asResult(raw: unknown): GitResult {
  const r = (raw || {}) as Partial<GitResult>;
  return {
    ok: !!r.ok,
    stdout: r.stdout || "",
    stderr: r.stderr || "",
    cmd: r.cmd || "",
  };
}

/** How often the open panel re-reads where file changes can't be followed. */
const SNAPSHOT_POLL_MS = 10_000;

export function GitPanel({
  projectId,
  path,
  rootPath,
  projectName,
  open,
  scope = "root",
}: {
  projectId: string;
  path: string;
  rootPath?: string;
  projectName: string;
  open: boolean;
  scope?: GitToolkitScope;
}) {
  const requestedView = useUI((s) => s.gitPanel?.view ?? "main");
  const panelProjectId = useUI((s) => s.gitPanel?.projectId);
  const resolvedProjectId = projectId || panelProjectId || "";
  const [view, setView] = useState<GitPanelView>(requestedView);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<GitResult | null>(null);
  const [prOpen, setPrOpen] = useState(false);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [createWtOpen, setCreateWtOpen] = useState(false);
  const projectColor = useUI((s) => s.projects.find((p) => p.id === resolvedProjectId)?.color);
  const wantPullRequests = useUI((s) => !!s.gitPanel?.openPullRequests);
  useEffect(() => {
    if (!open || !wantPullRequests) return;
    setPrOpen(true);
    const panel = uiStore.get().gitPanel;
    if (panel?.openPullRequests) {
      uiStore.set({ gitPanel: { ...panel, openPullRequests: false } });
    }
  }, [open, wantPullRequests]);

  const snapQuery = useGitSnapshot(path, open);
  useLiveFolder(path, () => void snapQuery.refetch(), { enabled: open && !!path, pollMs: SNAPSHOT_POLL_MS });
  const linked = scope === "worktree";
  const branchQuery = useGitBranchSet(path, open && view === "branches" && !linked);
  const stashQuery = useGitStashes(path, open && view === "stashes");
  const worktreeQuery = useGitWorktrees(path, open && view === "worktrees");
  const snap = asSnapshot(snapQuery.data);

  useEffect(() => {
    if (!open) return;
    if (linked && (requestedView === "branches" || requestedView === "worktrees" || requestedView === "graph")) {
      setView("main");
    } else {
      setView(requestedView);
    }
  }, [open, requestedView, linked]);

  // The pull request follows the branch, whoever switched it: this panel, or
  // the agent in its terminal.
  const branch = snap?.branch;
  const lastBranch = useRef(branch);
  useEffect(() => {
    const was = lastBranch.current;
    lastBranch.current = branch;
    if (was && branch && was !== branch) void branchChanged(path);
  }, [path, branch]);

  useEffect(() => {
    if (!open || busy) return;
    // Debounced polling: coalesce with Go in-flight status, avoid storms.
    let timer = 0;
    const tick = () => {
      if (!document.hidden) void snapQuery.refetch();
      timer = window.setTimeout(tick, 4000);
    };
    timer = window.setTimeout(tick, 4000);
    return () => window.clearTimeout(timer);
  }, [open, busy, snapQuery.refetch]);

  const run = async (op: string, fn: () => Promise<unknown>): Promise<boolean> => {
    setBusy(op);
    setError(null);
    try {
      const result = asResult(await fn());
      // Also after a failure: a pull or stash that stops at a conflict has
      // changed the repo.
      invalidateGit(path);
      if (rootPath && rootPath !== path) invalidateGit(rootPath);
      if (!result.ok) {
        setError(result);
        return false;
      }
      return true;
    } catch (err) {
      setError({
        ok: false,
        stdout: "",
        stderr: err instanceof Error ? err.message : String(err),
        cmd: "",
      });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const push = async (): Promise<boolean> => {
    const ok = await run("push", () => GitPush(path));
    if (ok) void branchChanged(path);
    return ok;
  };

  // Pull first: a push is refused while the branch is behind.
  const sync = async () => {
    if (!snap) return;
    if (snap.upstream && snap.behind > 0 && !(await run("pull", () => GitPull(path)))) return;
    if (!snap.upstream || snap.ahead > 0) await push();
  };

  const commit = async (message: string, andPush: boolean) => {
    const ok = await run(andPush ? "commit-push" : "commit", () => GitCommit(path, message));
    if (!ok) return;
    setCommitDraft(path, "");
    if (andPush) await push();
  };

  const stash = async () => {
    const name = await prompt({
      title: "Stash changes",
      placeholder: "Name (optional)",
      confirmLabel: "Stash",
    });
    if (name === null) return;
    await run("stash", () => GitStash(path, name.trim()));
  };

  if (view === "graph") {
    return (
      <GitGraphView
        projectId={resolvedProjectId}
        path={path}
        refreshKey={`${snap?.head}:${snap?.branch}:${snap?.ahead}:${snap?.behind}:${snap?.inProgress}`}
        onBack={() => setView("main")}
      />
    );
  }

  if (view === "branches" && !linked) {
    const set = branchQuery.data;
    const branchError = branchQuery.error ? String(branchQuery.error) : undefined;
    return (
      <GitBranchSwitcher
        local={set?.local ?? []}
        remote={set?.remote ?? []}
        current={set?.current || snap?.branch || ""}
        dirty={!!snap?.dirty}
        busy={busy}
        loading={!set && !branchQuery.error}
        error={branchError || (!error?.ok ? error?.stderr : undefined)}
        onBack={() => setView("main")}
        onCheckout={async (name) => {
          const ok = await run(`checkout:${name}`, () => GitCheckout(path, name));
          if (ok) setView("main");
        }}
        onCheckoutRemote={async (name) => {
          const ok = await run(`checkout:${name}`, () => GitCheckoutRemoteBranch(path, name));
          if (ok) setView("main");
        }}
        onCreate={async (name) => {
          const ok = await run("create", () => GitCreateBranch(path, name));
          if (ok) setView("main");
        }}
        onDelete={async (name) => {
          setBusy(`delete:${name}`);
          setError(null);
          try {
            let result = asResult(await GitDeleteBranch(path, name, false));
            if (!result.ok && result.stderr.toLowerCase().includes("not fully merged")) {
              setBusy(null);
              const force = await confirm({
                title: "Not fully merged",
                description: `${name} has commits that aren’t on this branch. Delete anyway?`,
                confirmLabel: "Delete anyway",
                destructive: true,
              });
              if (!force) {
                return;
              }
              setBusy(`delete:${name}`);
              result = asResult(await GitDeleteBranch(path, name, true));
            }
            if (!result.ok) {
              setError(result);
              return;
            }
            invalidateGit(path);
          } catch (err) {
            setError({
              ok: false,
              stdout: "",
              stderr: err instanceof Error ? err.message : String(err),
              cmd: "",
            });
          } finally {
            setBusy(null);
          }
        }}
        onClearError={() => setError(null)}
      />
    );
  }

  if (view === "stashes") {
    const stashes = ((stashQuery.data || []) as Array<{ ref?: string; message?: string; age?: string }>).map(
      (s) => ({
        ref: s.ref || "",
        message: s.message || "",
        age: s.age || "",
      })
    );
    return (
      <GitStashList
        stashes={stashes}
        busy={busy}
        error={!error?.ok ? error?.stderr : undefined}
        onBack={() => setView("main")}
        onPop={async (ref) => {
          const ok = await run(`stash-pop:${ref}`, () => GitStashPop(path, ref));
          if (ok) setView("main");
        }}
        onApply={(ref) => void run(`stash-apply:${ref}`, () => GitStashApply(path, ref))}
        onDrop={async (ref) => {
          const ok = await run(`stash-drop:${ref}`, () => GitStashDrop(path, ref));
          if (ok) void stashQuery.refetch();
        }}
      />
    );
  }

  if (view === "worktrees" && !linked) {
    const worktrees = asWorktrees(worktreeQuery.data);
    return (
      <>
      <GitWorktreeList
        worktrees={worktrees}
        busy={busy}
        error={!error?.ok ? error?.stderr : undefined}
        onBack={() => setView("main")}
        onCreate={resolvedProjectId ? () => setCreateWtOpen(true) : undefined}
        onNewSession={
          resolvedProjectId ? (cwd) => void createAgentChat(resolvedProjectId, { cwd }) : undefined
        }
        onRemove={async (wtPath) => {
          setBusy(`worktree-remove:${wtPath}`);
          setError(null);
          const label = worktrees.find((w) => w.path === wtPath)?.branch || wtPath;
          const failed = await removeWorktree(path, wtPath, label);
          if (failed) setError({ ok: false, stdout: "", stderr: failed, cmd: "" });
          else if (failed === "") void worktreeQuery.refetch();
          setBusy(null);
        }}
        onPrune={() => void run("prune", () => GitPruneWorktrees(path))}
      />
      {resolvedProjectId ? (
        <CreateWorktreeDialog
          open={createWtOpen}
          onOpenChange={setCreateWtOpen}
          projectId={resolvedProjectId}
          path={rootPath || path}
        />
      ) : null}
      </>
    );
  }

  const canPublish = !!snap && !snap.upstream && snap.hasRemote && !!snap.head && snap.branch !== "HEAD";
  const canPush = canPublish || (snap?.ahead ?? 0) > 0;
  const stagedCount = snap?.files.filter((f) => f.staged).length ?? 0;
  const dirty = !!snap?.dirty;
  const loading = snapQuery.isLoading && !snap;
  const conflicted = (snap?.files ?? []).filter((f) => f.conflicted);
  const changeFiles = (snap?.files ?? []).filter((f) => !f.conflicted);
  const operation = snap?.inProgress || "";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-sidebar">
      <div className="relative z-20 flex min-w-0 shrink-0 items-start gap-1 border-b border-sidebar-border/80 bg-sidebar px-2 py-1.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 px-1.5 py-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            {linked ? (
              <>
                {loading ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                ) : (
                  <FolderTree className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="min-w-0 truncate text-[13px] font-medium">
                  {snap?.branch || "HEAD"}
                </span>
              </>
            ) : (
              <DropdownMenu open={branchMenuOpen} onOpenChange={setBranchMenuOpen}>
                <DropdownMenuTrigger
                  aria-label="Switch branch"
                  title={snap?.branch || "HEAD"}
                  className="-ml-1 inline-flex h-6 min-w-0 max-w-full items-center gap-1.5 rounded-md px-1.5 text-[13px] font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent"
                >
                  {loading ? (
                    <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                  ) : (
                    <GitBranchIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="min-w-0 truncate">{snap?.branch || "HEAD"}</span>
                  <ChevronDown className="size-3 shrink-0 opacity-60" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="flex max-h-80 w-72 flex-col">
                  <BranchPickerMenu
                    path={path}
                    open={branchMenuOpen}
                    onClose={() => setBranchMenuOpen(false)}
                    onAfterCheckout={() => void snapQuery.refetch()}
                  />
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
          <p className="flex min-w-0 items-center gap-1.5 pl-5 text-[11px] text-muted-foreground">
            <ProjectDot color={projectColor} />
            <span className="truncate">{linked ? `${projectName} · worktree` : projectName}</span>
          </p>
        </div>
        <GitActionRow
          ahead={snap?.ahead ?? 0}
          behind={snap?.behind ?? 0}
          canPush={canPush}
          canPublish={canPublish}
          busy={busy}
          onPull={() => void run("pull", () => GitPull(path))}
          onPush={() => void push()}
        />
        <GitOverflowMenu
          scope={scope}
          branch={snap?.branch || ""}
          dirty={dirty}
          stashCount={snap?.stashCount ?? 0}
          busy={busy}
          onSwitchBranch={() => setView("branches")}
          onFetch={() => void run("fetch", () => GitFetch(path))}
          onStash={() => void stash()}
          onPop={() => void run("stash-pop", () => GitStashPop(path, ""))}
          onOpenStashes={() => setView("stashes")}
          onOpenWorktrees={() => setView("worktrees")}
          onOpenGraph={() => setView("graph")}
          onOpenPullRequests={() => setPrOpen(true)}
        />
      </div>

      <ConflictsSection
        conflicted={conflicted}
        operation={operation}
        busy={busy}
        onOpenFile={(file) =>
          openFileViewer({ projectId: resolvedProjectId || null, repoPath: path, path: file.path })
        }
        onAccept={(files, side) =>
          void run(files.length === 1 ? `resolve:${files[0].path}` : `resolve-${side}`, () =>
            GitResolveConflict(
              path,
              files.map((f) => f.path),
              side
            )
          )
        }
        onMarkResolved={(files) =>
          void run("mark-resolved", () =>
            GitStagePaths(
              path,
              files.map((f) => f.path)
            )
          )
        }
        onContinue={() => void run("continue", () => GitContinueOperation(path))}
        onAbort={() => void run("abort", () => GitAbortOperation(path))}
      />

      <DevToolProblems
        path={path}
        projectId={resolvedProjectId}
        enabled={open}
        className="mx-3 mb-2 rounded-md bg-muted/40 px-2.5 py-2"
      />

      {error && !error.ok ? (
        <div className="mx-3 mb-2 rounded-md bg-destructive/10 px-2.5 py-1.5">
          <p className="max-h-14 overflow-auto whitespace-pre-wrap text-[11px] text-destructive">
            {error.stderr || "git command failed"}
          </p>
          {error.cmd ? (
            <button
              type="button"
              className="mt-1 cursor-pointer text-[11px] text-muted-foreground hover:text-foreground"
              onClick={() => runGitInTerminal(error.cmd)}
            >
              Run in terminal
            </button>
          ) : null}
        </div>
      ) : null}


      {dirty || changeFiles.length > 0 ? (
        <div className="flex min-h-0 flex-auto flex-col overflow-hidden">
          <GitFileList
            files={changeFiles}
            busy={busy}
            onStage={(files, busyId) =>
              void run(busyId || (files.length === 1 ? `file:${files[0].path}` : "stage-paths"), () =>
                GitStagePaths(
                  path,
                  files.map((f) => f.path)
                )
              )
            }
            onUnstage={(files, busyId) =>
              void run(busyId || (files.length === 1 ? `file:${files[0].path}` : "unstage-paths"), () =>
                GitUnstagePaths(
                  path,
                  files.map((f) => f.path)
                )
              )
            }
            onStageAll={() => void run("stage-all", () => GitStageAll(path))}
            onUnstageAll={() => void run("unstage-all", () => GitUnstageAll(path))}
            onDiscard={(files, staged, busyId) =>
              void run(busyId || (files.length === 1 ? `discard:${files[0].path}` : "discard-paths"), () =>
                GitDiscardPaths(
                  path,
                  files.map((f) => f.path),
                  staged
                )
              )
            }
            onDiscardAll={() => void run("discard-all", () => GitDiscardAll(path))}
            onReview={() => openReview(projectId || resolvedProjectId, path, "uncommitted")}
            onOpenFile={(file, staged) =>
              openDiffViewer({
                projectId: projectId || resolvedProjectId,
                repoPath: path,
                path: file.path,
                oldPath: file.oldPath,
                staged,
              })
            }
          />
          <GitCommitBox
            path={path}
            canCommit={stagedCount > 0}
            busy={busy}
            onCommit={(message) => void commit(message, false)}
            onCommitPush={(message) => void commit(message, true)}
          />
        </div>
      ) : (
        <GitEmptyState
          loading={loading}
          ahead={snap?.ahead ?? 0}
          behind={snap?.behind ?? 0}
          canPublish={canPublish}
          syncing={busy === "push" || busy === "pull"}
          onSync={() => void sync()}
          isRepo={snap ? snap.isRepo : true}
          error={snap?.error}
          onReview={() => openReview(projectId || resolvedProjectId, path, "all")}
        />
      )}

      <ReviewNotesTray scopeKey={path} projectId={projectId || resolvedProjectId} />

      <PullRequestPanel
        open={prOpen}
        onOpenChange={setPrOpen}
        path={path}
        projectName={projectName}
      />
      {resolvedProjectId ? (
        <CreateWorktreeDialog
          open={createWtOpen}
          onOpenChange={setCreateWtOpen}
          projectId={resolvedProjectId}
          path={rootPath || path}
        />
      ) : null}
    </div>
  );
}
