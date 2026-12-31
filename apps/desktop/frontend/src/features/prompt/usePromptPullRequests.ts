import { useEffect, useMemo, useRef, useState } from "react";
import { usePullRequestList } from "@/features/pull-request/queries";
import { matchPullRequests, pullRequestEmptyNote } from "./promptMatch";
import { rememberPullRequests, type PromptPullRequest } from "./promptSources";

/** Each search is a call to GitHub, so a number isn't looked up digit by digit. */
export const PULL_REQUEST_DEBOUNCE_MS = 200;

const NONE: PromptPullRequest[] = [];

/** The pull requests of a folder's repository for what is typed after "#"; undefined asks for none. */
export function usePromptPullRequests(
  folder: string,
  projectId: string,
  query: string | undefined
): { prs: PromptPullRequest[]; note: string | null } {
  const asking = query !== undefined;
  const [settled, setSettled] = useState("");
  useEffect(() => {
    if (query === undefined) return;
    const timer = window.setTimeout(() => setSettled(query), PULL_REQUEST_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  const { data, isFetching } = usePullRequestList(folder, settled, "open", asking);
  // The last list stays up while the next is fetched.
  const last = useRef<{ folder: string; prs: PromptPullRequest[] }>({ folder: "", prs: NONE });
  return useMemo(() => {
    if (!asking) return { prs: NONE, note: null };
    if (!folder) return { prs: NONE, note: "Pick a project to tag pull requests" };
    if (data?.prs) {
      last.current = { folder, prs: data.prs };
      rememberPullRequests(projectId, data.prs);
    }
    const prs = last.current.folder === folder ? last.current.prs : NONE;
    const matched = matchPullRequests(query, prs);
    const note = pullRequestEmptyNote({
      folder,
      query,
      matchedCount: matched.length,
      hasData: !!data,
      available: !!data?.available,
      isFetching,
    });
    return { prs: matched, note };
  }, [asking, data, isFetching, folder, projectId, query]);
}
