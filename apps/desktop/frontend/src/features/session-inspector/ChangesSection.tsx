import { openChangesReview } from "@/features/files";
import { openGitToolkitAt } from "@/features/git";
import { openPullRequest } from "@/features/pull-request";
import { gitFolder } from "@/lib/checkout";
import { invalidateGit } from "@/queries";
import { uiStore } from "@/store/ui";
import { BranchPRMeta } from "./BranchPRMeta";
import { useInspector, useRefresh } from "./inspectorContext";
import { InspectorSection } from "./InspectorSection";
import { PullRequestRow } from "./PullRequestRow";
import { textButton } from "./styles";
import type { SessionGit } from "./types";
import { useSessionChanges } from "./useSessionChanges";

type Props = {
  sessionId: string;
  projectId: string | null;
  /** The folder the session works in. */
  path: string;
  git: SessionGit | undefined;
};

/** What the session has changed: its pull requests, and what isn't committed. */
export function ChangesSection({ sessionId, projectId, path, git }: Props) {
  const { collapsed } = useInspector();
  const isRepo = !!git?.isRepo;
  const dirty = !!git?.dirty;
  const { branch, branchRaised, others, stats, uncommitted, summary, refresh } = useSessionChanges({
    sessionId,
    path,
    enabled: !!projectId && !!path,
    open: !collapsed.changes,
    isRepo,
    dirty,
  });
  useRefresh(() => {
    invalidateGit(path);
    refresh();
  });

  const openPR = (number: number) => projectId && openPullRequest(projectId, number, sessionId);
  const openReview = () => projectId && openChangesReview(projectId, gitFolder(uiStore.get(), projectId, sessionId));
  const openGit = () =>
    projectId && void openGitToolkitAt({ projectId, paneId: `project:${projectId}`, view: "main" }, sessionId);

  const files = dirty
    ? uncommitted > 0
      ? `${uncommitted} uncommitted file${uncommitted === 1 ? "" : "s"}`
      : "Uncommitted changes"
    : null;

  return (
    <InspectorSection id="changes" summary={summary}>
      {!isRepo ? (
        <p className="text-xs text-muted-foreground">Not a git repository.</p>
      ) : (
        <div className="space-y-2">
          {branch || others.length ? (
            <div className="flex flex-col gap-0.5">
              {branch ? (
                <PullRequestRow
                  pr={branch}
                  onOpen={() => openPR(branch.number)}
                  meta={<BranchPRMeta pr={branch} raised={branchRaised} stats={stats} />}
                />
              ) : null}
              {others.map((pr) => (
                <PullRequestRow key={pr.number} pr={pr} onOpen={() => openPR(pr.number)} />
              ))}
            </div>
          ) : null}
          <div className="flex items-center gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate">{files ?? "Nothing uncommitted"}</span>
            {projectId ? (
              <>
                <button type="button" className={textButton} onClick={openReview}>
                  Review
                </button>
                <button type="button" className={`${textButton} -mr-1.5`} onClick={openGit}>
                  Git panel
                </button>
              </>
            ) : null}
          </div>
        </div>
      )}
    </InspectorSection>
  );
}
