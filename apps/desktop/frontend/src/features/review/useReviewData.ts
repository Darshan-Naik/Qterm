import { useEffect, useMemo, useRef } from "react";
import { parseDiff, reuseUnchanged, type DiffFile } from "@/features/diff";
import { useLiveFolder } from "@/hooks/useLiveFolder";
import { useGitReview, type GitReviewScopeInput } from "@/queries";

export type ReviewCommit = { hash: string; subject: string; author: string; ts: number };

export type ReviewData = {
  files: DiffFile[];
  fullContext: boolean;
  base: string | null;
  head: string | null;
  commits: ReviewCommit[];
};

/** How often the working tree is re-read where file changes can't be followed. */
const POLL_MS = 5_000;

/**
 * The review for a scope from the query cache: it opens on the last answer
 * and refreshes behind it. A commit can't change, so it is read once. Out of
 * sight (`shown` false) it stops following the files, and catches up when back.
 */
export function useReviewData(path: string, scope: GitReviewScopeInput, enabled = true, shown = true) {
  const q = useGitReview(path, scope, enabled);
  const { refetch } = q;
  const live = enabled && scope.kind !== "commit";

  useLiveFolder(path, () => void refetch(), { enabled: live && shown && !!path, pollMs: POLL_MS });
  const wasShown = useRef(shown);
  useEffect(() => {
    if (shown && !wasShown.current && live) void refetch();
    wasShown.current = shown;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only coming back into sight asks
  }, [shown]);

  const raw = q.data;
  const patch = raw?.ok ? raw.patch || "" : null;
  const fullContext = !!raw?.fullContext;
  // Re-parse only when the patch text changed, and keep unchanged files'
  // objects so their rows don't re-render.
  const previous = useRef<DiffFile[] | null>(null);
  const files = useMemo(() => {
    if (patch === null) return null;
    const parsed = parseDiff(patch);
    // With whole-file context git's single hunk header says nothing.
    const next = fullContext ? parsed.map((f) => ({ ...f, lines: f.lines.filter((l) => l.kind !== "hunk") })) : parsed;
    return reuseUnchanged(previous.current, next);
  }, [patch, fullContext]);
  useEffect(() => {
    if (files) previous.current = files;
  }, [files]);

  const data: ReviewData | null =
    files && raw
      ? {
          files,
          fullContext,
          base: raw.base ?? null,
          head: raw.head ?? null,
          commits: (raw.commits ?? []) as ReviewCommit[],
        }
      : null;

  const error = raw && !raw.ok ? raw.error || "Could not load changes" : q.error ? String(q.error) : null;
  return { data, error, fetching: q.isFetching, refetch };
}
