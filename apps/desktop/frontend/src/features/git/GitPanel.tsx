import { useCallback, useEffect, useState } from "react";
import { FolderTree, GitBranch as GitBranchIcon, Loader2 } from "lucide-react";
import { confirm } from "@/lib/confirm";
import { openChangesReview, openDiffViewer } from "@/features/files";
import { invalidateGit, useGitBranches, useGitSnapshot, useGitStashes, useGitWorktrees } from "@/queries";
import { uiStore, useUI, type GitPanelView } from "@/store/ui";
import {
  GitAbortOperation,
  GitCheckout,
  GitCommit,
  GitContinueOperation,
  GitCreateBranch,
  GitDeleteBranch,
  GitDiscard,
  GitDiscardAll,
  GitFetch,
  GitPull,
  GitPush,
  GitPruneWorktrees,
  GitRemoveWorktreeWithCleanup,
  GitResolveConflict,
  GitStage,
  GitStageAll,
  GitStash,
  GitStashApply,
  GitStashDrop,
  GitStashPop,
  GitUnstage,
  GitUnstageAll,
  ListGitBranches,
  SuggestGitCommitMessage,
} from "../../../wailsjs/go/main/App";
import type { GitBranch } from "./types";
import { PullRequestPanel } from "@/features/pull-request";
import { openFileViewer } from "@/features/files";
import { GitActionRow } from "./GitActionRow";
import { GitBranchSwitcher } from "./GitBranchSwitcher";
import { GitCommitBox } from "./GitCommitBox";
import { ConflictsSection } from "./ConflictsSection";
import { CreateWorktreeDialog } from "./CreateWorktreeDialog";
import { GitEmptyState } from "./GitEmptyState";
import { GitFileList } from "./GitFileList";
import { GitGraphView } from "./GitGraphView";
import { GitOverflowMenu } from "./GitOverflowMenu";
import { GitStashList } from "./GitStashList";
import { GitWorktreeList } from "./GitWorktreeList";
import { runGitInTerminal, type GitToolkitScope } from "./gitScope";
import { asSnapshot, asWorktrees, type GitFile, type GitResult } from "./types";

function asResult(raw: unknown): GitResult {
  const r = (raw || {}) as Partial<GitResult>;
  return {
    ok: !!r.ok,
    stdout: r.stdout || "",
    stderr: r.stderr || "",
    cmd: r.cmd || "",
  };
}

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
  const [message, setMessage] = useState("");
  const [prOpen, setPrOpen] = useState(false);
  const [createWtOpen, setCreateWtOpen] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const wantPullRequests = useUI((s) => !!s.gitPanel?.openPullRequests);
  const cleanupScript = useUI((s) => {
    const id = projectId || s.gitPanel?.projectId || "";
    return s.projects.find((p) => p.id === id)?.worktreeCleanup || "";
  });

  useEffect(() => {
    if (!open || !wantPullRequests) return;
    setPrOpen(true);
    const panel = uiStore.get().gitPanel;
    if (panel?.openPullRequests) {
      uiStore.set({ gitPanel: { ...panel, openPullRequests: false } });
    }
  }, [open, wantPullRequests]);

  const snapQuery = useGitSnapshot(path, open);
  const branchQuery = useGitBranches(path, open && view === "branches");
  const stashQuery = useGitStashes(path, open && view === "stashes");
  const worktreeQuery = useGitWorktrees(path, open && view === "worktrees");
  const snap = asSnapshot(snapQuery.data);
  
  // Direct fetch state for branches (more reliable than query)
  const [fetchedBranches, setFallbackBranches] = useState<GitBranch[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(false);
  
  // Prefer directly fetched data, fall back to query data
  const branches = (fetchedBranches.length > 0 ? fetchedBranches : branchQuery.data || []) as Array<{
    name?: string;
    current?: boolean;
    date?: number;
  }>;

  const linked = scope === "worktree";

  useEffect(() => {
    if (!open) return;
    if (linked && (requestedView === "branches" || requestedView === "worktrees" || requestedView === "graph")) {
      setView("main");
    } else {
      setView(requestedView);
    }
  }, [open, requestedView, linked]);

  // Always fetch branches directly when view becomes "branches"
  // This ensures branches load reliably regardless of query state
  const fetchBranches = useCallback(() => {
    if (!path || linked) return;
    setBranchesLoading(true);
    ListGitBranches(path)
      .then((data) => {
        setFallbackBranches(data as GitBranch[]);
      })
      .catch((err) => {
        console.error("Failed to fetch branches:", err);
      })
      .finally(() => {
        setBranchesLoading(false);
      });
  }, [path, linked]);

  useEffect(() => {
    setFallbackBranches([]);
  }, [path]);

  useEffect(() => {
    if (open && view === "branches" && !linked) {
      fetchBranches();
    }
  }, [open, view, linked, fetchBranches]);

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
      if (!result.ok) {
        setError(result);
        return false;
      }
      invalidateGit(path);
      if (rootPath && rootPath !== path) invalidateGit(rootPath);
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

  const toggleFile = (file: GitFile) => {
    const next = file.unstaged ? GitStage : GitUnstage;
    void run(`file:${file.path}`, () => next(path, file.path));
  };

  const commit = async (andPush: boolean) => {
    const ok = await run(andPush ? "commit-push" : "commit", () => GitCommit(path, message));
    if (!ok) return;
    setMessage("");
    if (andPush) await run("push", () => GitPush(path));
  };

  if (view === "graph") {
    return <GitGraphView path={path} onBack={() => setView("main")} />;
  }

  if (view === "branches" && !linked) {
    const isLoading = branchesLoading || ((branchQuery.isLoading || branchQuery.isFetching) && branches.length === 0);
    const branchError = branchQuery.error ? String(branchQuery.error) : undefined;
    return (
      <GitBranchSwitcher
        branches={branches.map((b) => ({
          name: b.name || "",
          current: !!b.current,
          date: Number(b.date) || 0,
        }))}
        current={snap?.branch || ""}
        dirty={!!snap?.dirty}
        busy={busy}
        loading={isLoading}
        error={branchError || (!error?.ok ? error?.stderr : undefined)}
        onBack={() => setView("main")}
        onCheckout={async (name) => {
          const ok = await run(`checkout:${name}`, () => GitCheckout(path, name));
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
            fetchBranches();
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
        onRemove={async (wtPath) => {
          setBusy(`worktree-remove:${wtPath}`);
          setError(null);
          try {
            let result = asResult(
              await GitRemoveWorktreeWithCleanup(path, wtPath, false, cleanupScript)
            );
            if (!result.ok && result.stderr.toLowerCase().includes("local changes")) {
              setBusy(null);
              const force = await confirm({
                title: "Worktree has local changes",
                description: "Remove it anyway? Uncommitted work in that folder will be lost.",
                confirmLabel: "Remove anyway",
                destructive: true,
              });
              if (!force) {
                return;
              }
              setBusy(`worktree-remove:${wtPath}`);
              result = asResult(
                await GitRemoveWorktreeWithCleanup(path, wtPath, true, cleanupScript)
              );
            }
            if (!result.ok) {
              setError(result);
              return;
            }
            invalidateGit(path);
            void worktreeQuery.refetch();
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

  const canPush = !!snap && (snap.ahead > 0 || !snap.upstream);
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
            {loading ? (
              <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
            ) : linked ? (
              <FolderTree className="size-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <GitBranchIcon className="size-3.5 shrink-0 text-muted-foreground" />
            )}
            {linked ? (
              <span className="min-w-0 truncate text-[13px] font-medium">
                {snap?.branch || "HEAD"}
              </span>
            ) : (
              <button
                type="button"
                className="min-w-0 truncate text-left text-[13px] font-medium hover:underline"
                onClick={() => setView("branches")}
              >
                {snap?.branch || "HEAD"}
              </button>
            )}
          </div>
          <p className="min-w-0 truncate pl-5 text-[11px] text-muted-foreground">
            {linked ? `${projectName} · worktree` : projectName}
          </p>
        </div>
        <GitActionRow
          ahead={snap?.ahead ?? 0}
          behind={snap?.behind ?? 0}
          canPush={canPush}
          busy={busy}
          onPull={() => void run("pull", () => GitPull(path))}
          onPush={() => void run("push", () => GitPush(path))}
        />
        <GitOverflowMenu
          scope={scope}
          branch={snap?.branch || ""}
          dirty={dirty}
          stashCount={snap?.stashCount ?? 0}
          busy={busy}
          onSwitchBranch={() => setView("branches")}
          onFetch={() => void run("fetch", () => GitFetch(path))}
          onStash={async () => {
            const ok = await run("stash", () => GitStash(path, message.trim()));
            if (ok) setMessage("");
          }}
          onPop={async () => {
            const ok = await run("stash-pop", () => GitStashPop(path, ""));
            if (ok) setMessage("");
          }}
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
          void run(`resolve-${side}`, () =>
            GitResolveConflict(
              path,
              files.map((f) => f.path),
              side
            )
          )
        }
        onMarkResolved={(files) =>
          void run("mark-resolved", async () => {
            let last: GitResult = { ok: true, stdout: "", stderr: "", cmd: "" };
            for (const f of files) {
              last = asResult(await GitStage(path, f.path));
              if (!last.ok) return last;
            }
            return last;
          })
        }
        onContinue={() => void run("continue", () => GitContinueOperation(path))}
        onAbort={() => void run("abort", () => GitAbortOperation(path))}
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

      <div className="flex items-center justify-end px-3 py-1.5">
        <button
          type="button"
          className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground"
          onClick={() => openChangesReview(projectId, path)}
        >
          Review changes
        </button>
      </div>

      {dirty || changeFiles.length > 0 ? (
        <div className="flex min-h-0 flex-auto flex-col overflow-hidden">
          <GitFileList
            files={changeFiles}
            busy={busy}
            onToggle={toggleFile}
            onStageAll={() => void run("stage-all", () => GitStageAll(path))}
            onUnstageAll={() => void run("unstage-all", () => GitUnstageAll(path))}
            onDiscard={(file, staged) => void run(`discard:${file.path}`, () => GitDiscard(path, file.path, staged))}
            onDiscardAll={() => void run("discard-all", () => GitDiscardAll(path))}
            onOpenFile={(file, staged) =>
              openDiffViewer({
                projectId,
                repoPath: path,
                path: file.path,
                oldPath: file.oldPath,
                staged,
              })
            }
          />
          <GitCommitBox
            message={message}
            onMessage={setMessage}
            canCommit={stagedCount > 0}
            busy={busy}
            onCommit={() => void commit(false)}
            onCommitPush={() => void commit(true)}
            suggesting={suggesting}
            onSuggest={() => {
              void (async () => {
                setSuggesting(true);
                try {
                  const sug = await SuggestGitCommitMessage(path);
                  if (sug?.ok && sug.message) setMessage(sug.message);
                  else if (sug?.error) {
                    setError({ ok: false, stdout: "", stderr: sug.error, cmd: "" });
                  }
                } finally {
                  setSuggesting(false);
                }
              })();
            }}
          />
        </div>
      ) : (
        <GitEmptyState
          loading={loading}
          ahead={snap?.ahead ?? 0}
          behind={snap?.behind ?? 0}
          isRepo={snap ? snap.isRepo : true}
          error={snap?.error}
        />
      )}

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
