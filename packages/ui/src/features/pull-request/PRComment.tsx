import { useState } from "react";
import { Pencil, SmilePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WithTooltip } from "@/components/ui/tooltip";
import { confirm } from "@/lib/confirm";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import {
  DeletePullRequestComment,
  EditPullRequestComment,
  ReactPullRequestComment,
} from "../../../wailsjs/go/main/App";
import { PRMarkdown } from "./PRMarkdown";
import type { PRAct, PullRequestComment } from "./types";

/** GitHub's reactions, in its picker's order. */
const REACTIONS = [
  { content: "THUMBS_UP", emoji: "👍", label: "Thumbs up" },
  { content: "THUMBS_DOWN", emoji: "👎", label: "Thumbs down" },
  { content: "LAUGH", emoji: "😄", label: "Laugh" },
  { content: "HOORAY", emoji: "🎉", label: "Hooray" },
  { content: "CONFUSED", emoji: "😕", label: "Confused" },
  { content: "HEART", emoji: "❤️", label: "Heart" },
  { content: "ROCKET", emoji: "🚀", label: "Rocket" },
  { content: "EYES", emoji: "👀", label: "Eyes" },
] as const;

export const TEXTAREA_CLASS =
  "block w-full resize-y rounded-lg border border-input/90 bg-background/60 px-3 py-2 text-sm leading-relaxed text-foreground shadow-xs transition-[border-color,box-shadow] duration-150 placeholder:text-muted-foreground/70 hover:border-foreground/20 focus-visible:border-ring/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25";

const ACTION_CLASS =
  "flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-hover hover:text-foreground focus-visible:opacity-100 group-hover/comment:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100";

/** One comment: who, when, what, its reactions, and edit/delete for your own. */
export function PRComment({
  path,
  number,
  comment,
  act,
  verb,
  verbTone,
}: {
  path: string;
  number: number;
  comment: PullRequestComment;
  act: PRAct;
  /** Shown after the author, e.g. "approved". */
  verb?: string;
  verbTone?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [picker, setPicker] = useState(false);
  const ts = Date.parse(comment.createdAt);

  const react = (content: string) => {
    if (pending) return;
    setPicker(false);
    const mine = comment.reactions.some((r) => r.content === content && r.viewerReacted);
    setPending(true);
    void act(null, () => ReactPullRequestComment(path, number, comment.id, content, !mine)).finally(() =>
      setPending(false)
    );
  };

  const save = () => {
    const body = draft?.trim();
    if (!body || pending) return;
    if (body === comment.body.trim()) {
      setDraft(null);
      return;
    }
    setPending(true);
    void act("Comment updated", () => EditPullRequestComment(path, number, comment.id, comment.kind, body))
      .then((ok) => ok && setDraft(null))
      .finally(() => setPending(false));
  };

  const remove = async () => {
    const ok = await confirm({ title: "Delete this comment?", confirmLabel: "Delete", destructive: true });
    if (!ok) return;
    setPending(true);
    void act("Comment deleted", () => DeletePullRequestComment(path, number, comment.id, comment.kind)).finally(
      () => setPending(false)
    );
  };

  return (
    <div className="group/comment flex min-w-0 flex-col gap-1 px-3 py-2">
      <div className="flex min-w-0 items-center gap-1.5 text-xs">
        <span className="truncate font-medium text-foreground">{comment.author}</span>
        {verb ? <span className={cn("shrink-0 text-muted-foreground", verbTone)}>{verb}</span> : null}
        {Number.isFinite(ts) ? (
          <span className="shrink-0 text-meta text-muted-foreground/70">{formatTime(ts)}</span>
        ) : null}
        <span className="flex-1" />
        {comment.canReact ? (
          <Popover open={picker} onOpenChange={setPicker}>
            <WithTooltip label="React">
              <PopoverTrigger asChild>
                <button type="button" aria-label="Add a reaction" className={ACTION_CLASS}>
                  <SmilePlus className="size-3" />
                </button>
              </PopoverTrigger>
            </WithTooltip>
            <PopoverContent align="end" className="flex w-auto gap-0.5 p-1">
              {REACTIONS.map((r) => (
                <button
                  key={r.content}
                  type="button"
                  aria-label={r.label}
                  onClick={() => react(r.content)}
                  className="flex size-7 items-center justify-center rounded text-sm hover:bg-hover"
                >
                  {r.emoji}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        ) : null}
        {comment.canEdit && draft === null ? (
          <WithTooltip label="Edit">
            <button type="button" aria-label="Edit comment" className={ACTION_CLASS} onClick={() => setDraft(comment.body)}>
              <Pencil className="size-3" />
            </button>
          </WithTooltip>
        ) : null}
        {comment.canDelete ? (
          <WithTooltip label="Delete">
            <button
              type="button"
              aria-label="Delete comment"
              disabled={pending}
              className={cn(ACTION_CLASS, "hover:text-destructive")}
              onClick={() => void remove()}
            >
              <Trash2 className="size-3" />
            </button>
          </WithTooltip>
        ) : null}
      </div>
      {draft !== null ? (
        <div className="flex flex-col gap-1.5">
          <textarea
            autoFocus
            value={draft}
            rows={Math.min(12, Math.max(3, draft.split("\n").length + 1))}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
              if (e.key === "Escape") {
                e.stopPropagation();
                setDraft(null);
              }
            }}
            className={TEXTAREA_CLASS}
          />
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <WithTooltip label="⌘↵">
              <Button size="sm" disabled={pending || !draft.trim()} onClick={save}>
                Save
              </Button>
            </WithTooltip>
          </div>
        </div>
      ) : comment.body.trim() ? (
        <PRMarkdown source={comment.body} />
      ) : null}
      {comment.reactions.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {comment.reactions.map((r) => {
            const known = REACTIONS.find((x) => x.content === r.content);
            if (!known) return null;
            return (
              <button
                key={r.content}
                type="button"
                disabled={!comment.canReact || pending}
                aria-pressed={r.viewerReacted}
                aria-label={known.label}
                onClick={() => react(r.content)}
                className={cn(
                  "inline-flex h-5 items-center gap-1 rounded-full border px-1.5 text-meta tabular-nums transition-colors enabled:hover:bg-hover",
                  r.viewerReacted ? "border-primary/50 bg-primary/10 text-foreground" : "border-border/60 text-muted-foreground"
                )}
              >
                <span>{known.emoji}</span>
                {r.count}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
