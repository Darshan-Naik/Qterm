import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ReplyPullRequestThread, ResolvePullRequestThread } from "../../../wailsjs/go/main/App";
import { usePRDraft } from "./drafts";
import { PRComment, TEXTAREA_CLASS } from "./PRComment";
import { usePRThreadQueue } from "./threadQueue";
import type { PRAct, PullRequestThread } from "./types";

const HUNK_TAIL = 6;

function HunkTail({ hunk }: { hunk: string }) {
  const lines = hunk.split("\n").slice(-HUNK_TAIL);
  return (
    <pre className="overflow-x-auto border-b border-border/40 py-1 font-mono text-[11px] leading-[1.5]">
      {lines.map((line, i) => (
        <div
          key={i}
          className={cn(
            "px-3",
            line.startsWith("+") && "bg-emerald-500/10",
            line.startsWith("-") && "bg-rose-500/10",
            line.startsWith("@@") && "text-muted-foreground"
          )}
        >
          {line || " "}
        </div>
      ))}
    </pre>
  );
}

/**
 * One review conversation: comments, a reply box, resolve/unresolve. Inline
 * (inside the diff) it skips the path and hunk the diff already shows.
 */
export function PRThread({
  path,
  number,
  thread,
  act,
  inline = false,
  onShowFile,
}: {
  path: string;
  number: number;
  thread: PullRequestThread;
  act: PRAct;
  inline?: boolean;
  onShowFile?: (file: string) => void;
}) {
  // Resolved threads start folded, and fold again when resolved elsewhere.
  const [open, setOpen] = useState(!thread.resolved);
  const was = useRef(thread.resolved);
  useEffect(() => {
    if (was.current === thread.resolved) return;
    was.current = thread.resolved;
    setOpen(!thread.resolved);
  }, [thread.resolved]);
  const [reply, setReply] = usePRDraft(path, number, thread.id);
  const [pending, setPending] = useState(false);
  const { queuedIds, canQueue, toggleThread } = usePRThreadQueue();
  const queued = queuedIds.has(thread.id);

  const send = () => {
    const body = reply.trim();
    if (!body || pending) return;
    setPending(true);
    void act("Reply posted", () => ReplyPullRequestThread(path, number, thread.id, body))
      .then((ok) => ok && setReply(""))
      .finally(() => setPending(false));
  };

  const toggleResolved = () => {
    setPending(true);
    void act(thread.resolved ? "Conversation reopened" : "Conversation resolved", () =>
      ResolvePullRequestThread(path, number, thread.id, !thread.resolved)
    ).finally(() => setPending(false));
  };

  const where = `${thread.path}${thread.line > 0 ? `:${thread.line}` : ""}`;
  const first = thread.comments[0]?.author ?? "Conversation";

  return (
    <div
      className={cn(
        "overflow-hidden rounded-md border bg-background transition-colors",
        queued ? "border-primary/60 ring-1 ring-primary/20" : "border-border/60"
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5 bg-muted/40 px-2 py-1 text-[11.5px]">
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? "Collapse conversation" : "Expand conversation"}
          onClick={() => setOpen((v) => !v)}
          className="flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
        >
          <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
        </button>
        {inline ? (
          <span className="min-w-0 truncate text-muted-foreground">
            {first}
            {thread.comments.length > 1 ? ` +${thread.comments.length - 1}` : ""}
          </span>
        ) : (
          <WithTooltip label={onShowFile ? "Show in Files" : where}>
            <button
              type="button"
              disabled={!onShowFile}
              onClick={() => onShowFile?.(thread.path)}
              className="min-w-0 truncate font-mono text-[11px] enabled:hover:underline"
            >
              {where}
            </button>
          </WithTooltip>
        )}
        <span className="flex-1" />
        {thread.outdated ? <span className="shrink-0 text-[10.5px] text-muted-foreground">Outdated</span> : null}
        {thread.resolved ? <span className="shrink-0 text-[10.5px] text-status-success">Resolved</span> : null}
        {canQueue ? (
          <WithTooltip label={queued ? "Remove from agent brief" : "Queue for agent"}>
            <button
              type="button"
              aria-pressed={queued}
              onClick={(e) => {
                e.stopPropagation();
                toggleThread(thread.id);
              }}
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium transition-colors",
                queued
                  ? "bg-primary/15 text-primary hover:bg-primary/20"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
            >
              {queued ? <Check className="size-3" /> : <Plus className="size-3" />}
              <span>{queued ? "Queued" : "Queue"}</span>
            </button>
          </WithTooltip>
        ) : null}
      </div>
      {open ? (
        <>
          {!inline && thread.diffHunk ? <HunkTail hunk={thread.diffHunk} /> : null}
          <div className="divide-y divide-border/40">
            {thread.comments.map((c) => (
              <PRComment key={c.id} path={path} number={number} comment={c} act={act} />
            ))}
          </div>
          {thread.canReply || thread.canResolve ? (
            <div className="flex flex-col gap-1.5 border-t border-border/40 px-3 py-2">
              {thread.canReply ? (
                <textarea
                  value={reply}
                  rows={1}
                  placeholder="Reply"
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
                  }}
                  className={TEXTAREA_CLASS}
                />
              ) : null}
              <div className="flex justify-end gap-1.5">
                {thread.canResolve ? (
                  <Button size="sm" variant="outline" disabled={pending} onClick={toggleResolved}>
                    {thread.resolved ? "Unresolve" : "Resolve"}
                  </Button>
                ) : null}
                {thread.canReply ? (
                  <WithTooltip label="⌘↵">
                    <Button size="sm" disabled={pending || !reply.trim()} onClick={send}>
                      Reply
                    </Button>
                  </WithTooltip>
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
