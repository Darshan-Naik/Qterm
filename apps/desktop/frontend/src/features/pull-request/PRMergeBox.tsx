import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  Check,
  ChevronRight,
  CircleDashed,
  GitMerge,
  GitPullRequest,
  Minus,
  RefreshCw,
  RotateCw,
  ScrollText,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { confirm } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import {
  DisablePullRequestAutoMerge,
  MarkPullRequestReady,
  MergePullRequest,
  RerunPullRequestChecks,
  UpdatePullRequestBranch,
} from "../../../wailsjs/go/main/App";
import { pickMergeMethod, readLastMergeMethod, rememberMergeMethod } from "./mergeMethod";
import type { PRAct, PRCheckStatus, PRMergeMethod, PullRequestCheck, PullRequestDetail } from "./types";

const METHOD_LABEL: Record<PRMergeMethod, string> = {
  squash: "Squash and merge",
  merge: "Create a merge commit",
  rebase: "Rebase and merge",
};

const CHECK_ICON: Record<PRCheckStatus, { Icon: typeof Check; tone: string; label: string }> = {
  passing: { Icon: Check, tone: "text-status-success", label: "Passing" },
  failing: { Icon: X, tone: "text-status-error", label: "Failing" },
  pending: { Icon: CircleDashed, tone: "text-status-waiting", label: "Running" },
  skipped: { Icon: Minus, tone: "text-muted-foreground", label: "Skipped" },
};

const REVIEW_LABEL = {
  approved: "Approved",
  "changes-requested": "Changes requested",
  "review-required": "Review required",
};

function checksSummary(checks: PullRequestCheck[]): string {
  if (checks.length === 0) return "No checks";
  const n = (s: PRCheckStatus) => checks.filter((c) => c.status === s).length;
  return (
    [
      [n("failing"), "failing"],
      [n("pending"), "running"],
      [n("passing"), "passing"],
      [n("skipped"), "skipped"],
    ] as const
  )
    .filter(([count]) => count > 0)
    .map(([count, label]) => `${count} ${label}`)
    .join(", ");
}

const ROW = "flex items-center justify-between gap-2 border-t border-border/60 px-3 py-2";

/**
 * Checks, review state and the merge controls. The button only enables when
 * main reports no block reason, and main re-checks right before merging.
 */
export function PRMergeBox({
  path,
  pr,
  busy,
  act,
  onShowLog,
  onFixChecks,
}: {
  path: string;
  pr: PullRequestDetail;
  busy: boolean;
  act: PRAct;
  onShowLog: (check: PullRequestCheck) => void;
  onFixChecks: () => void;
}) {
  const failing = useMemo(() => pr.checkList.filter((c) => c.status === "failing"), [pr.checkList]);
  const [showChecks, setShowChecks] = useState(failing.length > 0);
  const [method, setMethod] = useState<PRMergeMethod | null>(() =>
    pickMergeMethod(pr.mergeMethods, readLastMergeMethod(), pr.defaultMergeMethod)
  );
  const [deleteBranch, setDeleteBranch] = useState(!pr.crossRepository);

  useEffect(() => {
    if (!method || !pr.mergeMethods.includes(method)) {
      setMethod(pickMergeMethod(pr.mergeMethods, readLastMergeMethod(), pr.defaultMergeMethod));
    }
  }, [pr.mergeMethods, pr.defaultMergeMethod, method]);

  const live = pr.state === "open" || pr.state === "draft";
  const worst: PRCheckStatus = failing.length
    ? "failing"
    : pr.checkList.some((c) => c.status === "pending")
      ? "pending"
      : pr.checkList.length
        ? "passing"
        : "skipped";
  const WorstIcon = CHECK_ICON[worst].Icon;
  const failedRuns = [...new Set(failing.map((c) => c.runId).filter((r): r is string => !!r))];
  const conflicting = pr.mergeBlockReason.startsWith("Conflicts");
  const canAuto =
    pr.state === "open" && pr.autoMergeAllowed && !pr.autoMergeMethod && !!pr.mergeBlockReason && !conflicting && pr.canMerge;

  const pickMethod = (m: PRMergeMethod) => {
    setMethod(m);
    rememberMergeMethod(m);
  };

  const merge = async () => {
    if (!method || pr.mergeBlockReason) return;
    const ok = await confirm({
      title: `Merge #${pr.number} into ${pr.baseRefName}?`,
      description: METHOD_LABEL[method] + (deleteBranch && !pr.deleteBranchDefault ? ", then delete the branch." : "."),
      confirmLabel: "Merge",
    });
    if (!ok) return;
    rememberMergeMethod(method);
    await act("Pull request merged", () =>
      MergePullRequest(path, pr.number, {
        method,
        headOid: pr.headOid,
        deleteBranch: deleteBranch && !pr.deleteBranchDefault && !pr.crossRepository,
        auto: false,
      })
    );
  };

  return (
    <div className="rounded-md border border-border/60 bg-muted/20 text-[12px]">
      <button
        type="button"
        disabled={pr.checkList.length === 0}
        aria-expanded={showChecks}
        onClick={() => setShowChecks((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left enabled:hover:bg-accent/40"
      >
        <WorstIcon className={cn("size-3.5 shrink-0", CHECK_ICON[worst].tone)} />
        <span className="min-w-0 flex-1 truncate">{checksSummary(pr.checkList)}</span>
        {pr.checkList.length > 0 ? (
          <ChevronRight className={cn("size-3.5 text-muted-foreground transition-transform", showChecks && "rotate-90")} />
        ) : null}
      </button>
      {showChecks && pr.checkList.length > 0 ? (
        <ul className="border-t border-border/60 py-1">
          {pr.checkList.map((c, i) => {
            const { Icon, tone, label } = CHECK_ICON[c.status];
            return (
              <li key={`${c.name}:${i}`} className="flex items-center gap-2 px-3 py-0.5">
                <Icon className={cn("size-3 shrink-0", tone)} aria-label={label} />
                {c.url ? (
                  <WithTooltip label="Open on GitHub">
                    <button
                      type="button"
                      onClick={() => BrowserOpenURL(c.url)}
                      className="min-w-0 flex-1 truncate text-left text-muted-foreground hover:text-foreground hover:underline"
                    >
                      {c.name}
                    </button>
                  </WithTooltip>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{c.name}</span>
                )}
                {c.jobId && c.status === "failing" ? (
                  <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => onShowLog(c)}>
                    <ScrollText className="size-3" />
                    Log
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {live && failing.length > 0 ? (
        <div className={ROW}>
          <span className="min-w-0 truncate text-muted-foreground">
            {failing.length} failing
          </span>
          <div className="flex shrink-0 gap-1.5">
            {failedRuns.length > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  void act("Re-running failed jobs", async () => {
                    for (const run of failedRuns) {
                      const res = await RerunPullRequestChecks(path, pr.number, run);
                      if (!res?.ok) return res;
                    }
                    return { ok: true };
                  })
                }
              >
                <RotateCw className="size-3.5" />
                Re-run failed
              </Button>
            ) : null}
            <WithTooltip label="Send failing checks and log tails to the focused agent">
              <Button size="sm" variant="outline" disabled={busy} onClick={onFixChecks}>
                <Bot className="size-3.5" />
                Fix failing checks
              </Button>
            </WithTooltip>
          </div>
        </div>
      ) : null}

      {pr.reviewDecision || pr.reviewers.length > 0 ? (
        <div className="flex items-center gap-2 border-t border-border/60 px-3 py-2">
          <span
            className={cn(
              "shrink-0",
              pr.reviewDecision === "approved" && "text-status-success",
              pr.reviewDecision === "changes-requested" && "text-status-error"
            )}
          >
            {pr.reviewDecision ? REVIEW_LABEL[pr.reviewDecision] : "Awaiting review"}
          </span>
          {pr.reviewers.length > 0 ? (
            <span className="min-w-0 truncate text-muted-foreground">· {pr.reviewers.join(", ")}</span>
          ) : null}
        </div>
      ) : null}

      {pr.state === "open" && (pr.behindBase || pr.canUpdateBranch) ? (
        <div className={ROW}>
          <span className="min-w-0 truncate text-muted-foreground">
            {pr.behindBase ? `Behind ${pr.baseRefName}.` : `Bring in the latest ${pr.baseRefName}.`}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void act("Branch updated", () => UpdatePullRequestBranch(path, pr.number, pr.headOid))}
          >
            <RefreshCw className="size-3.5" />
            Update branch
          </Button>
        </div>
      ) : null}

      {pr.state === "draft" ? (
        <div className={ROW}>
          <span className="min-w-0 truncate text-muted-foreground">Still a draft.</span>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void act("Ready for review", () => MarkPullRequestReady(path, pr.number))}
          >
            <GitPullRequest className="size-3.5" />
            Ready for review
          </Button>
        </div>
      ) : null}

      {pr.state === "open" ? (
        <div className="flex flex-col gap-2 border-t border-border/60 px-3 py-2">
          {pr.autoMergeMethod ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-status-success">Auto-merge on ({pr.autoMergeMethod}).</span>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void act("Auto-merge off", () => DisablePullRequestAutoMerge(path, pr.number))}
              >
                Disable
              </Button>
            </div>
          ) : pr.mergeBlockReason ? (
            <div className="text-status-waiting">{pr.mergeBlockReason}</div>
          ) : (
            <div className="text-status-success">Ready to merge.</div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {pr.mergeMethods.length > 1 ? (
              <div role="radiogroup" aria-label="Merge method" className="flex overflow-hidden rounded-md ring-1 ring-input">
                {pr.mergeMethods.map((m) => (
                  <WithTooltip key={m} label={METHOD_LABEL[m]}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={method === m}
                      onClick={() => pickMethod(m)}
                      className={cn(
                        "px-2 py-1 text-[11px] capitalize transition-colors",
                        method === m ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {m}
                    </button>
                  </WithTooltip>
                ))}
              </div>
            ) : null}
            {!pr.deleteBranchDefault && !pr.crossRepository ? (
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                <input type="checkbox" checked={deleteBranch} onChange={(e) => setDeleteBranch(e.target.checked)} />
                Delete branch
              </label>
            ) : null}
            <span className="flex-1" />
            {canAuto && method ? (
              <WithTooltip label="Merge when requirements are met">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void act("Auto-merge on", () =>
                      MergePullRequest(path, pr.number, { method, headOid: pr.headOid, deleteBranch: false, auto: true })
                    )
                  }
                >
                  Enable auto-merge
                </Button>
              </WithTooltip>
            ) : null}
            <Button size="sm" disabled={busy || !method || !!pr.mergeBlockReason} onClick={() => void merge()}>
              <GitMerge className="size-3.5" />
              {method ? METHOD_LABEL[method] : "Merge"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
