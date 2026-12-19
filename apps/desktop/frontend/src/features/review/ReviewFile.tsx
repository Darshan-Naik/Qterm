import { memo, useMemo, useState } from "react";
import { ArrowUpRight, ChevronRight, CircleCheck, FileDiff, Plus, X } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { DiffRow, useDiffHighlight, type DiffFile, type DiffLine } from "@/features/diff";
import { cn } from "@/lib/utils";
import { foldRows } from "./foldRows";
import { ReviewFoldBar } from "./ReviewFoldBar";
import type { ReviewNote, ReviewNoteInput, ReviewNoteSide } from "./reviewNotes";

const STATUS_TAG: Partial<Record<DiffFile["status"], string>> = {
  added: "Added",
  deleted: "Deleted",
  renamed: "Renamed",
};

const DIFF_CHUNK_SIZE = 50;

const HEADER_BUTTON =
  "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground";

function lineAnchorOf(line: DiffLine): { line: number; side: ReviewNoteSide } | null {
  if (line.kind === "hunk") return null;
  if (line.kind === "del" && line.oldNo != null) return { line: line.oldNo, side: "original" };
  if (line.newNo != null) return { line: line.newNo, side: "modified" };
  if (line.oldNo != null) return { line: line.oldNo, side: "original" };
  return null;
}

/**
 * One file of the review: header, then its changed rows with unchanged runs
 * folded. Memoized so ticking or folding another file leaves this one alone.
 */
export const ReviewFile = memo(function ReviewFile({
  file,
  expanded,
  viewed,
  notes,
  onToggleExpanded,
  onToggleViewed,
  onOpenFile,
  onOpenDiff,
  onAddNote,
}: {
  file: DiffFile;
  expanded: boolean;
  viewed: boolean;
  notes?: readonly ReviewNote[];
  onToggleExpanded: (path: string) => void;
  onToggleViewed: (path: string) => void;
  onOpenFile: (path: string) => void;
  onOpenDiff: (file: DiffFile) => void;
  onAddNote?: (note: ReviewNoteInput) => void;
}) {
  const [unfolded, setUnfolded] = useState<ReadonlySet<number>>(() => new Set());
  const [draftIdx, setDraftIdx] = useState<number | null>(null);
  const [draftText, setDraftText] = useState("");
  const blocks = useMemo(
    () => (expanded ? foldRows(file.lines, unfolded) : []),
    [expanded, file.lines, unfolded],
  );
  const highlight = useDiffHighlight(file.path, file.lines, { enabled: expanded, binary: file.binary });
  const slash = file.path.lastIndexOf("/");
  const name = slash >= 0 ? file.path.slice(slash + 1) : file.path;
  const dir = slash >= 0 ? file.path.slice(0, slash) : "";

  const notesByAnchor = useMemo(() => {
    const map = new Map<string, ReviewNote[]>();
    for (const note of notes ?? []) {
      const key = `${note.side}:${note.line}`;
      const list = map.get(key);
      if (list) list.push(note);
      else map.set(key, [note]);
    }
    return map;
  }, [notes]);

  const submitDraft = (line: DiffLine) => {
    const anchor = lineAnchorOf(line);
    const trimmed = draftText.trim();
    if (!anchor || !trimmed || !onAddNote) return;
    onAddNote({
      path: file.path,
      line: anchor.line,
      side: anchor.side,
      text: trimmed,
      codeSnippet: line.text,
    });
    setDraftIdx(null);
    setDraftText("");
  };

  return (
    <div
      data-review-path={file.path}
      className={cn(
        "scroll-mt-0 border-b border-border/60 [content-visibility:auto]",
        expanded ? "[contain-intrinsic-size:auto_240px]" : "[contain-intrinsic-size:auto_34px]",
      )}
    >
      <div className="sticky top-0 z-10 flex items-center gap-1.5 border-b border-border/40 bg-background px-2 py-1.5">
        <button
          type="button"
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
          onClick={() => onToggleExpanded(file.path)}
        >
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              expanded && "rotate-90",
            )}
          />
          <span
            className="min-w-0 truncate text-[12px]"
            title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
          >
            <span className={cn("font-medium", viewed && "text-muted-foreground")}>{name}</span>
            {file.oldPath ? (
              <span className="text-muted-foreground"> from {file.oldPath}</span>
            ) : dir ? (
              <span className="text-muted-foreground"> {dir}</span>
            ) : null}
          </span>
          {STATUS_TAG[file.status] ? (
            <span className="shrink-0 text-[10px] text-muted-foreground">
              {STATUS_TAG[file.status]}
            </span>
          ) : null}
        </button>
        {file.additions > 0 ? (
          <span className="shrink-0 text-[11px] tabular-nums text-emerald-500">
            +{file.additions}
          </span>
        ) : null}
        {file.deletions > 0 ? (
          <span className="shrink-0 text-[11px] tabular-nums text-rose-500">
            −{file.deletions}
          </span>
        ) : null}
        <WithTooltip label="Open diff">
          <button
            type="button"
            aria-label="Open diff"
            className={HEADER_BUTTON}
            onClick={() => onOpenDiff(file)}
          >
            <FileDiff className="size-3.5" />
          </button>
        </WithTooltip>
        {file.status !== "deleted" ? (
          <WithTooltip label="Open file">
            <button
              type="button"
              aria-label="Open file"
              className={HEADER_BUTTON}
              onClick={() => onOpenFile(file.path)}
            >
              <ArrowUpRight className="size-3.5" />
            </button>
          </WithTooltip>
        ) : null}
        <WithTooltip label={viewed ? "Mark as not viewed" : "Mark as viewed"}>
          <button
            type="button"
            aria-pressed={viewed}
            aria-label="Viewed"
            className={cn(HEADER_BUTTON, viewed && "text-primary hover:text-primary")}
            onClick={() => onToggleViewed(file.path)}
          >
            <CircleCheck className="size-3.5" />
          </button>
        </WithTooltip>
      </div>
      {expanded ? (
        file.binary ? (
          <p className="px-3 py-3 text-[11px] text-muted-foreground">Binary file not shown</p>
        ) : file.lines.length === 0 ? (
          <p className="px-3 py-3 text-[11px] text-muted-foreground">No content changes</p>
        ) : (
          <div className="overflow-x-auto pb-1">
            {blocks.map((block) => {
              if (block.kind === "fold") {
                return (
                  <ReviewFoldBar
                    key={`fold-${block.id}`}
                    count={block.to - block.from + 1}
                    onOpen={() => setUnfolded((cur) => new Set(cur).add(block.id))}
                  />
                );
              }
              const chunks = [];
              for (let start = block.from; start <= block.to; start += DIFF_CHUNK_SIZE) {
                const end = Math.min(block.to, start + DIFF_CHUNK_SIZE - 1);
                const rows = [];
                for (let i = start; i <= end; i++) {
                  const line = file.lines[i];
                  const anchor = onAddNote ? lineAnchorOf(line) : null;
                  const lineNotes = anchor
                    ? notesByAnchor.get(`${anchor.side}:${anchor.line}`)
                    : undefined;
                  const hasNote = Boolean(lineNotes && lineNotes.length > 0);
                  const composing = draftIdx === i;

                  rows.push(
                    <div
                      key={i}
                      className={cn(
                        "group/diffline relative",
                        hasNote && "bg-primary/8 shadow-[inset_2px_0_0_var(--primary)]",
                      )}
                    >
                      {anchor ? (
                        <button
                          type="button"
                          aria-label={`Add note on line ${anchor.line}`}
                          title={`Add note on line ${anchor.line}`}
                          onClick={() => {
                            setDraftIdx(composing ? null : i);
                            setDraftText("");
                          }}
                          className="pointer-events-none absolute left-0.5 top-0.5 z-[1] flex size-4 cursor-pointer items-center justify-center rounded bg-primary text-primary-foreground opacity-0 transition-opacity group-hover/diffline:pointer-events-auto group-hover/diffline:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
                        >
                          <Plus className="size-3" />
                        </button>
                      ) : null}
                      <DiffRow line={line} html={highlight?.get(i)} />
                      {hasNote ? (
                        <div className="mx-3 my-1 space-y-1">
                          {lineNotes!.map((note) => (
                            <div
                              key={note.id}
                              className="rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11.5px] text-foreground"
                            >
                              {note.text}
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {composing && anchor ? (
                        <div className="mx-3 my-1.5 max-w-md rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-md">
                          <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
                            <span className="font-medium text-foreground">
                              Line {anchor.line}
                              {anchor.side === "original" ? " (before changes)" : ""}
                            </span>
                            <button
                              type="button"
                              aria-label="Cancel note"
                              onClick={() => {
                                setDraftIdx(null);
                                setDraftText("");
                              }}
                              className="flex size-4 cursor-pointer items-center justify-center rounded hover:bg-accent hover:text-foreground"
                            >
                              <X className="size-3" />
                            </button>
                          </div>
                          <textarea
                            autoFocus
                            rows={2}
                            value={draftText}
                            onChange={(e) => setDraftText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                e.preventDefault();
                                setDraftIdx(null);
                                setDraftText("");
                              } else if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                submitDraft(line);
                              }
                            }}
                            placeholder="Add a review note… (Enter to save)"
                            className="w-full resize-none rounded-md border border-border/70 bg-background px-2 py-1 text-[12px] outline-none placeholder:text-muted-foreground/70 focus-visible:ring-1 focus-visible:ring-ring"
                          />
                          <div className="mt-1.5 flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setDraftIdx(null);
                                setDraftText("");
                              }}
                              className="cursor-pointer rounded px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={!draftText.trim()}
                              onClick={() => submitDraft(line)}
                              className="cursor-pointer rounded bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Add note
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>,
                  );
                }
                const estHeight = (end - start + 1) * 19;
                chunks.push(
                  <div
                    key={`chunk-${start}`}
                    className="[content-visibility:auto]"
                    style={{ containIntrinsicSize: `auto ${estHeight}px` }}
                  >
                    {rows}
                  </div>,
                );
              }
              return <div key={`rows-${block.from}`}>{chunks}</div>;
            })}
          </div>
        )
      ) : null}
    </div>
  );
});
