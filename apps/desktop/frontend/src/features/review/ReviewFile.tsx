import { memo, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronRight, FileDiff, MessageSquarePlus, Plus } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { DiffRow, useDiffHighlight, type DiffFile, type DiffLine } from "@/features/diff";
import { ViewedButton } from "@/features/diff/ViewedButton";
import { cn } from "@/lib/utils";
import { foldRows } from "./foldRows";
import { ReviewFoldBar } from "./ReviewFoldBar";
import { lineNumber, locateNote, sideOf } from "./locateNote";
import { ReviewNoteBox } from "./ReviewNoteBox";
import { ReviewNoteCard } from "./ReviewNoteCard";
import { MAX_QUOTED_LINES, noteLines, type ReviewNote, type ReviewNoteInput } from "./reviewNotes";
import { rowAttr, useRowSelection } from "./useRowSelection";

const STATUS_TAG: Partial<Record<DiffFile["status"], string>> = {
  added: "Added",
  deleted: "Deleted",
  renamed: "Renamed",
};

const DIFF_CHUNK_SIZE = 50;

const HEADER_BUTTON =
  "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground";

/** Rows a new note covers, or the note being rewritten. */
type Draft = { start: number; end: number; noteId?: string };

/** The note a run of rows would make: its version's lines among them. */
function noteAt(lines: readonly DiffLine[], start: number, end: number): Pick<ReviewNote, "line" | "endLine" | "side" | "codeSnippet"> | null {
  const side = sideOf(lines[start]);
  const own = lines.slice(start, end + 1).filter((l) => l.kind !== "hunk" && sideOf(l) === side);
  const first = own.length > 0 ? lineNumber(own[0], side) : null;
  const last = own.length > 0 ? lineNumber(own[own.length - 1], side) : null;
  if (first === null || last === null) return null;
  return {
    line: first,
    endLine: last > first ? last : undefined,
    side,
    codeSnippet: own
      .slice(0, MAX_QUOTED_LINES)
      .map((l) => l.text)
      .join("\n"),
  };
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
  onEditNote,
  onRemoveNote,
}: {
  file: DiffFile;
  expanded: boolean;
  viewed: boolean;
  notes?: readonly ReviewNote[];
  onToggleExpanded: (path: string) => void;
  onToggleViewed: (path: string) => void;
  onOpenFile: (path: string) => void;
  onOpenDiff: (file: DiffFile) => void;
  onAddNote: (note: ReviewNoteInput) => void;
  onEditNote: (id: string, text: string) => void;
  onRemoveNote: (id: string) => void;
}) {
  const [unfolded, setUnfolded] = useState<ReadonlySet<number>>(() => new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const { lines } = file;
  const { selection, read: readSelection, clear: clearSelection } = useRowSelection(bodyRef, lines);

  // Each note under its last row in today's diff; ones whose code is gone are
  // listed above the rows instead.
  const { placed, noted, unplaced } = useMemo(() => {
    const placed = new Map<number, ReviewNote[]>();
    const noted = new Set<number>();
    const unplaced: ReviewNote[] = [];
    for (const note of notes ?? []) {
      const at = locateNote(note, lines);
      if (!at) {
        unplaced.push(note);
        continue;
      }
      placed.set(at.end, [...(placed.get(at.end) ?? []), note]);
      for (let i = at.start; i <= at.end; i++) noted.add(i);
    }
    return { placed, noted, unplaced };
  }, [notes, lines]);

  const blocks = useMemo(() => {
    if (!expanded) return [];
    const keep = new Set(noted);
    if (draft) for (let i = draft.start; i <= draft.end; i++) keep.add(i);
    return foldRows(lines, unfolded, keep);
  }, [expanded, lines, unfolded, noted, draft]);
  const highlight = useDiffHighlight(file.path, file.lines, { enabled: expanded, binary: file.binary });
  const slash = file.path.lastIndexOf("/");
  const name = slash >= 0 ? file.path.slice(slash + 1) : file.path;
  const dir = slash >= 0 ? file.path.slice(0, slash) : "";

  // Shift-click stretches the note being written, within its version.
  const startNote = (index: number, stretch: boolean) => {
    if (stretch && draft && !draft.noteId && sideOf(lines[draft.start]) === sideOf(lines[index])) {
      setDraft({ start: Math.min(draft.start, index), end: Math.max(draft.end, index) });
    } else {
      setDraft({ start: index, end: index });
    }
  };
  const draftNote = draft && !draft.noteId ? noteAt(lines, draft.start, draft.end) : null;

  const renderRow = (i: number) => {
    const line = lines[i];
    const writing = draft !== null && !draft.noteId;
    const inDraft = writing && i >= draft.start && i <= draft.end;
    return (
      <div
        key={i}
        {...rowAttr(i)}
        className={cn(
          "group/diffline relative",
          (noted.has(i) || inDraft) && "bg-primary/8 shadow-[inset_2px_0_0_var(--primary)]",
        )}
      >
        {line.kind !== "hunk" ? (
          <button
            type="button"
            aria-label="Add note"
            title="Add note (Shift-click for a range)"
            onClick={(e) => startNote(i, e.shiftKey)}
            className="pointer-events-none absolute left-0.5 top-0.5 z-[1] flex size-4 cursor-pointer items-center justify-center rounded bg-primary text-primary-foreground opacity-0 transition-opacity group-hover/diffline:pointer-events-auto group-hover/diffline:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
          >
            <Plus className="size-3" />
          </button>
        ) : null}
        <DiffRow line={line} html={highlight?.get(i)} />
        {placed.get(i)?.map((note) =>
          draft?.noteId === note.id ? (
            <ReviewNoteBox
              key={note.id}
              label={noteLines(note)}
              initial={note.text}
              className="mx-3 my-1.5 max-w-3xl"
              onSave={(text) => {
                onEditNote(note.id, text);
                setDraft(null);
              }}
              onCancel={() => setDraft(null)}
            />
          ) : (
            <ReviewNoteCard
              key={note.id}
              note={note}
              onEdit={() => setDraft({ start: i, end: i, noteId: note.id })}
              onRemove={() => onRemoveNote(note.id)}
            />
          ),
        )}
        {draftNote && draft?.end === i ? (
          <ReviewNoteBox
            label={noteLines(draftNote)}
            className="mx-3 my-1.5 max-w-3xl"
            onSave={(text) => {
              onAddNote({ ...draftNote, path: file.path, text });
              setDraft(null);
            }}
            onCancel={() => setDraft(null)}
          />
        ) : null}
      </div>
    );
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
        <ViewedButton viewed={viewed} onToggle={() => onToggleViewed(file.path)} />
      </div>
      {expanded ? (
        file.binary ? (
          <p className="px-3 py-3 text-[11px] text-muted-foreground">Binary file not shown</p>
        ) : file.lines.length === 0 ? (
          <p className="px-3 py-3 text-[11px] text-muted-foreground">No content changes</p>
        ) : (
          <div ref={bodyRef} className="selectable relative overflow-x-auto pb-1" onMouseUp={readSelection}>
            {selection ? (
              <button
                type="button"
                // Before the click lands, so the selection is still there.
                onMouseDown={(e) => e.preventDefault()}
                onMouseUp={(e) => e.stopPropagation()}
                onClick={() => {
                  setDraft({ start: selection.start, end: selection.end });
                  clearSelection();
                }}
                style={{ top: selection.top, left: selection.left }}
                className="absolute z-20 inline-flex cursor-pointer items-center gap-1 rounded-md border border-border/70 bg-popover px-2 py-1 text-[11px] text-popover-foreground shadow-md transition-colors hover:bg-accent"
              >
                <MessageSquarePlus className="size-3" />
                Add note
              </button>
            ) : null}
            {unplaced.length > 0 ? (
              <div className="border-b border-border/40 py-1">
                <p className="px-3 pt-1 text-[10.5px] text-muted-foreground">On lines that have since changed</p>
                {unplaced.map((note) => (
                  <ReviewNoteCard key={note.id} note={note} onRemove={() => onRemoveNote(note.id)} />
                ))}
              </div>
            ) : null}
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
                for (let i = start; i <= end; i++) rows.push(renderRow(i));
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
