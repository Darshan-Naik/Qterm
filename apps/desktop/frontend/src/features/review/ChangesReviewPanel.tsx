import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronsDownUp,
  ChevronsUpDown,
  Loader2,
  PanelLeftClose,
  RefreshCw,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DiffFileTree, parseDiff, reuseUnchanged, type DiffFile } from "@/features/diff";
import { closeEditorOverlay, openDiffViewer, openFileViewer } from "@/features/files/open";
import { undockEditorOverlay } from "@/features/panels";
import { useUI } from "@/store/ui";
import { GetGitReviewDiff } from "../../../wailsjs/go/main/App";
import { ReviewFile } from "./ReviewFile";

/** Cap heavy review file mounts; grow on scroll to keep first paint light. */
const REVIEW_MOUNT_BATCH = 12;
const LARGE_FILE_CHANGES = 800;

type ReviewScopeKind = "all" | "uncommitted" | "commit";

type ReviewCommit = {
  hash: string;
  subject: string;
  author: string;
  ts: number;
};

type ReviewData = {
  files: DiffFile[];
  fullContext: boolean;
  base: string | null;
  head: string | null;
  commits: ReviewCommit[];
};

const POLL_MS = 5000;

export function ChangesReviewPanel({
  projectId,
  repoPath,
  undocked = false,
}: {
  projectId: string;
  repoPath?: string;
  undocked?: boolean;
}) {
  const project = useUI((s) => s.projects.find((p) => p.id === projectId) ?? null);
  const effectivePath = repoPath || project?.path || "";
  const [scopeKind, setScopeKind] = useState<ReviewScopeKind>("uncommitted");
  const [commitHash, setCommitHash] = useState("");
  const [review, setReview] = useState<ReviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [activePath, setActivePath] = useState<string | null>(null);
  const [mountLimit, setMountLimit] = useState(REVIEW_MOUNT_BATCH);
  const lastPatch = useRef<string | null>(null);
  const reqSeq = useRef(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMountLimit(REVIEW_MOUNT_BATCH);
    setFolded({});
  }, [scopeKind, commitHash, projectId, effectivePath]);

  const scope = useMemo(() => {
    if (scopeKind === "commit") return { kind: "commit", hash: commitHash };
    if (scopeKind === "all") return { kind: "all" };
    return { kind: "uncommitted" };
  }, [scopeKind, commitHash]);

  const applyResult = useCallback(
    (result: {
      ok?: boolean;
      patch?: string;
      fullContext?: boolean;
      base?: string | null;
      head?: string | null;
      commits?: ReviewCommit[];
      error?: string;
    }) => {
      if (!result?.ok) {
        setError(result?.error || "Could not load review");
        return;
      }
      setError(null);
      const meta = {
        fullContext: !!result.fullContext,
        base: result.base ?? null,
        head: result.head ?? null,
        commits: result.commits || [],
      };
      if (result.patch === lastPatch.current) {
        setReview((current) => (current ? { ...current, ...meta } : current));
        return;
      }
      lastPatch.current = result.patch || "";
      const parsed = parseDiff(result.patch || "");
      const files = result.fullContext
        ? parsed.map((file) => ({
            ...file,
            lines: file.lines.filter((l) => l.kind !== "hunk"),
          }))
        : parsed;
      setReview((current) => ({
        files: reuseUnchanged(current?.files, files),
        ...meta,
      }));
    },
    []
  );

  const load = useCallback(
    async (silent = false) => {
      if (!effectivePath) return;
      const seq = ++reqSeq.current;
      if (scopeKind === "commit" && !commitHash.trim()) {
        if (!silent) setLoading(true);
        try {
          const listing = (await GetGitReviewDiff(effectivePath, { kind: "all" })) as {
            ok?: boolean;
            commits?: ReviewCommit[];
            base?: string | null;
            head?: string | null;
            error?: string;
          };
          if (seq !== reqSeq.current) return;
          if (!listing?.ok) {
            setError(listing?.error || "Could not load commits");
            return;
          }
          setError(null);
          setReview((current) => ({
            files: current?.files ?? [],
            fullContext: current?.fullContext ?? false,
            base: listing.base ?? null,
            head: listing.head ?? null,
            commits: listing.commits || [],
          }));
        } catch (err) {
          if (seq === reqSeq.current) {
            setError(err instanceof Error ? err.message : String(err));
          }
        } finally {
          if (seq === reqSeq.current && !silent) setLoading(false);
        }
        return;
      }
      if (!silent) setLoading(true);
      try {
        const result = (await GetGitReviewDiff(effectivePath, scope)) as {
          ok?: boolean;
          patch?: string;
          fullContext?: boolean;
          base?: string | null;
          head?: string | null;
          commits?: ReviewCommit[];
          error?: string;
        };
        if (seq !== reqSeq.current) return;
        applyResult(result);
      } catch (err) {
        if (seq === reqSeq.current) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (seq === reqSeq.current && !silent) setLoading(false);
      }
    },
    [effectivePath, scope, scopeKind, commitHash, applyResult]
  );

  useEffect(() => {
    lastPatch.current = null;
    setReview(null);
    void load(false);
  }, [load]);

  useEffect(() => {
    if (scopeKind === "commit") return;
    const t = window.setInterval(() => {
      if (document.hidden) return;
      void load(true);
    }, POLL_MS);
    return () => window.clearInterval(t);
  }, [load, scopeKind]);

  const jumpTo = (path: string) => {
    setActivePath(path);
    const idx = review?.files.findIndex((f) => f.path === path) ?? -1;
    if (idx >= mountLimit) {
      setMountLimit(idx + REVIEW_MOUNT_BATCH);
      requestAnimationFrame(() => {
        const el = listRef.current?.querySelector(`[data-review-path="${CSS.escape(path)}"]`);
        el?.scrollIntoView({ block: "start" });
      });
      return;
    }
    const el = listRef.current?.querySelector(`[data-review-path="${CSS.escape(path)}"]`);
    el?.scrollIntoView({ block: "start" });
  };

  const isFileFolded = (file: DiffFile) =>
    folded[file.path] ?? file.additions + file.deletions > LARGE_FILE_CHANGES;

  const foldAll = (next: boolean) => {
    if (!review) return;
    const map: Record<string, boolean> = {};
    for (const file of review.files) map[file.path] = next;
    setFolded(map);
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border/70 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">Review changes</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {project?.name || "Project"}
            {review?.head ? ` · ${review.head}` : ""}
            {scopeKind === "all" && review?.base ? ` vs ${review.base.replace(/^origin\//, "")}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-md border border-border/60 p-0.5">
          {(
            [
              ["uncommitted", "Uncommitted"],
              ["all", "Branch"],
              ["commit", "Commit"],
            ] as const
          ).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              className={`rounded px-2 py-0.5 text-[11px] ${
                scopeKind === kind ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setScopeKind(kind)}
            >
              {label}
            </button>
          ))}
        </div>
        {scopeKind === "commit" ? (
          <select
            className="h-7 max-w-[14rem] rounded-md border border-border/60 bg-background px-2 text-[11px]"
            value={commitHash}
            onChange={(e) => setCommitHash(e.target.value)}
            aria-label="Select commit"
          >
            <option value="">Select commit</option>
            {(review?.commits || []).map((c) => (
              <option key={c.hash} value={c.hash}>
                {c.hash.slice(0, 7)} {c.subject}
              </option>
            ))}
          </select>
        ) : null}
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7"
            title="Fold all"
            aria-label="Fold all"
            onClick={() => foldAll(true)}
          >
            <ChevronsDownUp className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7"
            title="Expand all"
            aria-label="Expand all"
            onClick={() => foldAll(false)}
          >
            <ChevronsUpDown className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7"
            title="Refresh"
            aria-label="Refresh changes"
            onClick={() => void load(false)}
          >
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          </Button>
          {!undocked ? (
            <>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7"
                title="Open in window"
                aria-label="Open review in window"
                onClick={() => void undockEditorOverlay()}
              >
                <PanelLeftClose className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7"
                title="Close (Esc)"
                aria-label="Close review"
                onClick={() => closeEditorOverlay()}
              >
                <X className="size-3.5" />
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="border-b border-border/60 px-3 py-2 text-[12px] text-destructive">{error}</div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <div className="flex w-56 shrink-0 flex-col border-r border-border/60">
          <p className="px-3 py-2 text-[11px] text-muted-foreground">
            Files
            <span className="tabular-nums"> {review?.files.length ?? 0}</span>
          </p>
          <DiffFileTree
            files={review?.files ?? []}
            activePath={activePath}
            onJump={jumpTo}
            className="flex-1"
          />
        </div>
        <div
          ref={listRef}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto"
          onScroll={(e) => {
            if (!review || mountLimit >= review.files.length) return;
            const el = e.currentTarget;
            if (el.scrollTop + el.clientHeight < el.scrollHeight - 120) return;
            setMountLimit((n) => Math.min(review.files.length, n + REVIEW_MOUNT_BATCH));
          }}
        >
          {loading && !review ? (
            <div className="flex h-40 items-center justify-center gap-2 text-[12px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading…
            </div>
          ) : null}
          {review && review.files.length === 0 ? (
            <p className="px-4 py-8 text-center text-[12px] text-muted-foreground">No changes</p>
          ) : null}
          {review?.files.slice(0, mountLimit).map((file) => {
            const currentlyFolded = isFileFolded(file);
            return (
              <div key={file.path} className="group/review">
                <ReviewFile
                  file={file}
                  folded={currentlyFolded}
                  onToggleFold={() =>
                    setFolded((prev) => ({
                      ...prev,
                      [file.path]: !currentlyFolded,
                    }))
                  }
                />
                <div className="flex gap-2 border-b border-border/40 px-3 py-1.5 opacity-0 transition-opacity group-hover/review:opacity-100 group-focus-within/review:opacity-100">
                  <button
                    type="button"
                    className="text-[11px] text-muted-foreground hover:text-foreground"
                    onClick={() => openFileViewer({ projectId, repoPath: effectivePath, path: file.path })}
                  >
                    Open file
                  </button>
                  <button
                    type="button"
                    className="text-[11px] text-muted-foreground hover:text-foreground"
                    onClick={() =>
                      openDiffViewer({
                        projectId,
                        repoPath: effectivePath,
                        path: file.path,
                        staged: false,
                        oldPath: file.oldPath,
                        commit: scopeKind === "commit" ? commitHash : undefined,
                        base:
                          scopeKind === "all"
                            ? review.base || undefined
                            : scopeKind === "uncommitted"
                              ? "HEAD"
                              : undefined,
                      })
                    }
                  >
                    Open diff
                  </button>
                </div>
              </div>
            );
          })}
          {review && mountLimit < review.files.length ? (
            <p className="px-4 py-3 text-center text-[11px] text-muted-foreground">
              Showing {mountLimit} of {review.files.length}. Scroll for more.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
