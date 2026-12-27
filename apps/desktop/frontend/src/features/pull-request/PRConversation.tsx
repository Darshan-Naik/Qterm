import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Bot, Copy, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CommentPullRequest, ReviewPullRequest } from "../../../wailsjs/go/main/App";
import { usePRDraft } from "./drafts";
import { PRComment, TEXTAREA_CLASS } from "./PRComment";
import { PRMarkdown } from "./PRMarkdown";
import { PRMergeBox } from "./PRMergeBox";
import { PRStateIcon } from "./PRStateIcon";
import { PRThread } from "./PRThread";
import { usePRThreadQueue } from "./threadQueue";
import { STATE_LABEL, STATE_TONE, type PRAct, type PullRequestCheck, type PullRequestComment, type PullRequestDetail } from "./types";

const THREAD_FILTERS = [
  { value: "all", label: "All" },
  { value: "unresolved", label: "Unresolved" },
] as const;

const REVIEW_VERB: Record<string, { verb: string; tone?: string }> = {
  approved: { verb: "approved", tone: "text-status-success" },
  "changes-requested": { verb: "requested changes", tone: "text-status-error" },
  commented: { verb: "reviewed" },
  dismissed: { verb: "review dismissed" },
};

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h3 className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{title}</h3>
        <span className="flex-1" />
        {action}
      </div>
      {children}
    </section>
  );
}

/** Description, discussion, review threads, merge box and the comment box. */
export function PRConversation({
  path,
  pr,
  busy,
  act,
  onShowFile,
  onShowLog,
  onBrief,
}: {
  path: string;
  pr: PullRequestDetail;
  busy: boolean;
  act: PRAct;
  onShowFile: (file: string) => void;
  onShowLog: (check: PullRequestCheck) => void;
  onBrief: (kind: "checks" | "review") => void;
}) {
  const [comment, setComment] = usePRDraft(path, pr.number, "comment");
  const { queuedIds } = usePRThreadQueue();
  const unresolved = pr.threads.filter((t) => !t.resolved).length;
  // Nothing to narrow down when every thread is on one side.
  const canFilter = unresolved > 0 && unresolved < pr.threads.length;
  const [threadFilter, setThreadFilter] = useState<"all" | "unresolved">("all");
  const threads = canFilter && threadFilter === "unresolved" ? pr.threads.filter((t) => !t.resolved) : pr.threads;
  const queuedCount = pr.threads.filter((t) => queuedIds.has(t.id)).length;

  // Reviews read as comments in one time-ordered stream with the discussion.
  const stream = useMemo(() => {
    const items: { at: string; comment: PullRequestComment; verb?: string; tone?: string }[] = pr.comments.map((c) => ({
      at: c.createdAt,
      comment: c,
    }));
    for (const r of pr.reviews) {
      const v = REVIEW_VERB[r.state] ?? { verb: "reviewed" };
      items.push({
        at: r.submittedAt,
        verb: v.verb,
        tone: v.tone,
        comment: {
          id: r.id,
          kind: "issue",
          author: r.author,
          body: r.body,
          createdAt: r.submittedAt,
          url: "",
          canEdit: false,
          canDelete: false,
          canReact: false,
          reactions: [],
        },
      });
    }
    return items.sort((a, b) => a.at.localeCompare(b.at));
  }, [pr.comments, pr.reviews]);

  const send = async (verdict: "comment" | "approve" | "request-changes") => {
    const body = comment.trim();
    const ok =
      verdict === "comment"
        ? await act("Comment posted", () => CommentPullRequest(path, pr.number, body))
        : await act(verdict === "approve" ? "Approved" : "Changes requested", () =>
            ReviewPullRequest(path, pr.number, verdict, body)
          );
    if (ok) setComment("");
  };

  const live = pr.state === "open" || pr.state === "draft";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1.5">
        <h2 className="text-[15px] font-semibold leading-snug">
          {pr.title} <span className="font-normal text-muted-foreground">#{pr.number}</span>
        </h2>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted-foreground">
          <span className={cn("inline-flex items-center gap-1 font-medium", STATE_TONE[pr.state])}>
            <PRStateIcon state={pr.state} className="size-3.5" />
            {STATE_LABEL[pr.state]}
          </span>
          <span>{pr.author}</span>
          <span className="inline-flex min-w-0 items-center gap-1 font-mono text-[11px]">
            <span className="truncate">{pr.headRefName}</span>
            <WithTooltip label="Copy branch">
              <button
                type="button"
                aria-label="Copy branch name"
                className="flex size-4 shrink-0 items-center justify-center rounded hover:text-foreground"
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(pr.headRefName)
                    .then(() => toast.success("Branch copied"))
                    .catch(() => undefined)
                }
              >
                <Copy className="size-3" />
              </button>
            </WithTooltip>
            <ArrowRight className="size-3 shrink-0" />
            <span className="truncate">{pr.baseRefName}</span>
          </span>
          <span className="tabular-nums">
            <span className="text-status-success">+{pr.additions}</span>{" "}
            <span className="text-status-error">−{pr.deletions}</span>
          </span>
          {pr.labels.map((l) => (
            <span key={l} className="rounded-full border border-border/60 px-1.5 py-px text-[10.5px]">
              {l}
            </span>
          ))}
        </div>
      </header>

      {pr.body.trim() ? (
        <div className="rounded-md bg-muted/30 px-3 py-2">
          <PRMarkdown source={pr.body} />
        </div>
      ) : (
        <p className="text-[11.5px] text-muted-foreground">No description.</p>
      )}

      <PRMergeBox path={path} pr={pr} busy={busy} act={act} onShowLog={onShowLog} onFixChecks={() => onBrief("checks")} />

      {pr.threads.length > 0 ? (
        <Section
          title={`Review threads${unresolved ? ` · ${unresolved} open` : ""}${queuedCount ? ` · ${queuedCount} queued` : ""}`}
          action={
            <>
              {canFilter ? (
                <Segmented
                  label="Show review threads"
                  options={THREAD_FILTERS}
                  value={threadFilter}
                  onChange={setThreadFilter}
                />
              ) : null}
              {unresolved > 0 && live ? (
                <WithTooltip label="Send unresolved comments to the focused agent">
                  <Button size="sm" variant="outline" className="h-6 text-[11px]" disabled={busy} onClick={() => onBrief("review")}>
                    <Bot className="size-3.5" />
                    Address review comments
                  </Button>
                </WithTooltip>
              ) : null}
            </>
          }
        >
          {threads.map((t) => (
            <PRThread key={t.id} path={path} number={pr.number} thread={t} act={act} onShowFile={onShowFile} />
          ))}
        </Section>
      ) : null}

      {stream.length > 0 ? (
        <Section title="Conversation">
          <div className="divide-y divide-border/40 overflow-hidden rounded-md border border-border/60">
            {stream.map((it) => (
              <PRComment
                key={it.comment.id}
                path={path}
                number={pr.number}
                comment={it.comment}
                act={act}
                verb={it.verb}
                verbTone={it.tone}
              />
            ))}
          </div>
        </Section>
      ) : null}

      {live ? (
        <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
          <textarea
            value={comment}
            rows={3}
            placeholder="Leave a comment"
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && comment.trim()) void send("comment");
            }}
            className={TEXTAREA_CLASS}
          />
          <div className="flex flex-wrap gap-1.5">
            <WithTooltip label="⌘↵">
              <Button size="sm" disabled={busy || !comment.trim()} onClick={() => void send("comment")}>
                <Send className="size-3.5" />
                Comment
              </Button>
            </WithTooltip>
            {!pr.viewerIsAuthor ? (
              <>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void send("approve")}>
                  Approve
                </Button>
                <WithTooltip label={comment.trim() ? "" : "Write what to change first"}>
                  <span>
                    <Button size="sm" variant="ghost" disabled={busy || !comment.trim()} onClick={() => void send("request-changes")}>
                      Request changes
                    </Button>
                  </span>
                </WithTooltip>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
