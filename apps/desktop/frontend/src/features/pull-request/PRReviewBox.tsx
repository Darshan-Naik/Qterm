import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CommentPullRequest, ReviewPullRequest } from "../../../wailsjs/go/main/App";
import { usePRDraft } from "./drafts";
import { TEXTAREA_CLASS } from "./PRComment";
import type { PRAct, PullRequestDetail } from "./types";

/** What to say about the pull request as a whole: a comment, an approval or a request for changes. */
export function PRReviewBox({
  path,
  pr,
  busy,
  act,
  onDone,
  autoFocus,
  className,
}: {
  path: string;
  pr: PullRequestDetail;
  busy: boolean;
  act: PRAct;
  /** GitHub accepted what was posted. */
  onDone?: () => void;
  autoFocus?: boolean;
  className?: string;
}) {
  const [text, setText] = usePRDraft(path, pr.number, "comment");
  const body = text.trim();

  const send = async (verdict: "comment" | "approve" | "request-changes") => {
    const ok =
      verdict === "comment"
        ? await act("Comment posted", () => CommentPullRequest(path, pr.number, body))
        : await act(verdict === "approve" ? "Approved" : "Changes requested", () =>
            ReviewPullRequest(path, pr.number, verdict, body)
          );
    if (!ok) return;
    setText("");
    onDone?.();
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <textarea
        autoFocus={autoFocus}
        value={text}
        rows={3}
        placeholder="Leave a comment"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body && !busy) void send("comment");
        }}
        className={TEXTAREA_CLASS}
      />
      <div className="flex flex-wrap gap-1.5">
        <WithTooltip label="⌘↵">
          <Button size="sm" disabled={busy || !body} onClick={() => void send("comment")}>
            <Send className="size-3.5" />
            Comment
          </Button>
        </WithTooltip>
        {!pr.viewerIsAuthor ? (
          <>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void send("approve")}>
              Approve
            </Button>
            <WithTooltip label={body ? "" : "Write what to change first"}>
              <span>
                <Button size="sm" variant="ghost" disabled={busy || !body} onClick={() => void send("request-changes")}>
                  Request changes
                </Button>
              </span>
            </WithTooltip>
          </>
        ) : null}
      </div>
    </div>
  );
}
