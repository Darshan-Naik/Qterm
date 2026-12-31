import { memo, useMemo, useRef, useState, type MouseEvent } from "react";
import { ArrowUpRight, FileDiff, MessageSquarePlus } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { DiffRow, useDiffHighlight, type DiffFile, type DiffLine } from "@/features/diff";
import { DiffChunks } from "@/features/diff/DiffChunks";
import { DiffFileHeader } from "@/features/diff/DiffFileHeader";
import { DiffScroller } from "@/features/diff/DiffScroller";
import { longestLine } from "@/features/diff/rowLook";
import { useSyncedScroll } from "@/features/diff/useSyncedScroll";
import { cn } from "@/lib/utils";
import { foldRows } from "./foldRows";
import { ReviewFoldBar } from "./ReviewFoldBar";
import { lineNumber, locateNote, sideOf } from "./locateNote";
import { ReviewNoteCard } from "./ReviewNoteCard";
import { ReviewRowNotes, type RowDraft } from "./ReviewRowNotes";
import { ReviewSplitRows, type SplitSide } from "./ReviewSplitRows";
import { MAX_QUOTED_LINES, type ReviewNote, type ReviewNoteInput } from "./reviewNotes";
import { rowAttr, useRowSelection } from "./useRowSelection";

const NOTE_LABEL = "Add note (Shift-click for a range)";
/** A hunk's header is said once in a split, on the left. */
const HUNK_REST: DiffLine = { kind: "hunk", oldNo: null, newNo: null, text: "" };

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
  wrap,
  split,
  unfolded,
  notes,
  onUnfold,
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
  wrap: boolean;
  split: boolean;
  /** Runs of unmodified lines opened up, by their first row. */
  unfolded: ReadonlySet<number>;
  notes?: readonly ReviewNote[];
  onUnfold: (path: string, id: number) => void;
  onToggleExpanded: (path: string) => void;
  onToggleViewed: (path: string) => void;
  onOpenFile: (path: string) => void;
  onOpenDiff: (file: DiffFile) => void;
  onAddNote: (note: ReviewNoteInput) => void;
  onEditNote: (id: string, text: string) => void;
  onRemoveNote: (id: string) => void;
}) {
  const [draft, setDraft] = useState<RowDraft | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const panes = useSyncedScroll();
  const { path, lines } = file;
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
  const highlight = useDiffHighlight(path, lines, { enabled: expanded, binary: file.binary });
  const columns = expanded && !wrap ? longestLine(lines) : 0;

  // Shift-click stretches the note being written, within its version.
  const startNote = (index: number, stretch: boolean) => {
    if (stretch && draft && !draft.noteId && sideOf(lines[draft.start]) === sideOf(lines[index])) {
      setDraft({ start: Math.min(draft.start, index), end: Math.max(draft.end, index) });
    } else {
      setDraft({ start: index, end: index });
    }
  };
  const newDraft = draft && !draft.noteId ? draft : null;
  const newNote = newDraft && noteAt(lines, newDraft.start, newDraft.end);

  const marksOf = (i: number) => ({
    html: highlight?.get(i),
    wrap,
    selected: !!newDraft && i >= newDraft.start && i <= newDraft.end,
    noted: noted.has(i),
    onComment: lines[i].kind === "hunk" ? undefined : (e: MouseEvent) => startNote(i, e.shiftKey),
    commentLabel: NOTE_LABEL,
  });
  const renderCell = (i: number | null, side: SplitSide) => {
    if (i === null) return <DiffRow line={null} />;
    const line = lines[i].kind === "hunk" && side === "new" ? HUNK_REST : lines[i];
    return (
      <div {...rowAttr(i)} className="w-full min-w-0">
        <DiffRow line={line} side={side} {...marksOf(i)} />
      </div>
    );
  };
  const renderUnder = (i: number) => {
    const own = placed.get(i);
    const writing = newDraft?.end === i ? newNote : null;
    if (!own && !writing) return null;
    return (
      <ReviewRowNotes
        key={`notes-${i}`}
        notes={own}
        writing={writing}
        editingId={draft?.noteId}
        onEdit={(noteId) => setDraft({ start: i, end: i, noteId })}
        onClose={() => setDraft(null)}
        onAdd={(note) => onAddNote({ ...note, path })}
        onSave={onEditNote}
        onRemove={onRemoveNote}
      />
    );
  };

  const empty = file.binary ? "Binary file not shown" : lines.length === 0 ? "No content changes" : null;
  const rows = blocks.map((block) => {
    if (block.kind === "fold") {
      return (
        <ReviewFoldBar
          key={`fold-${block.id}`}
          count={block.to - block.from + 1}
          onOpen={() => onUnfold(path, block.id)}
        />
      );
    }
    if (split) {
      return (
        <ReviewSplitRows
          key={`rows-${block.from}`}
          lines={lines}
          from={block.from}
          to={block.to}
          columns={columns}
          wrap={wrap}
          renderCell={renderCell}
          renderUnder={renderUnder}
          paneRef={panes.ref}
          onPaneScroll={panes.onScroll}
        />
      );
    }
    return (
      <DiffChunks key={`rows-${block.from}`} count={block.to - block.from + 1}>
        {(at) => {
          const i = block.from + at;
          return (
            <div key={i} {...rowAttr(i)}>
              <DiffRow line={lines[i]} {...marksOf(i)} />
              {renderUnder(i)}
            </div>
          );
        }}
      </DiffChunks>
    );
  });

  return (
    <div
      data-review-path={path}
      className={cn(
        "border-b border-border/60 [content-visibility:auto]",
        expanded ? "[contain-intrinsic-size:auto_240px]" : "[contain-intrinsic-size:auto_34px]",
      )}
    >
      <DiffFileHeader
        file={file}
        expanded={expanded}
        viewed={viewed}
        onToggleExpanded={onToggleExpanded}
        onToggleViewed={onToggleViewed}
        className="sticky top-0 z-10"
        actions={
          <>
            <IconButton label="Open diff" onClick={() => onOpenDiff(file)}>
              <FileDiff />
            </IconButton>
            {file.status !== "deleted" ? (
              <IconButton label="Open file" onClick={() => onOpenFile(path)}>
                <ArrowUpRight />
              </IconButton>
            ) : null}
          </>
        }
      />
      {!expanded ? null : empty ? (
        <p className="px-3 py-3 text-xs text-muted-foreground">{empty}</p>
      ) : (
        <div ref={bodyRef} className="relative select-text" onMouseUp={readSelection}>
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
              className="absolute z-20 inline-flex items-center gap-1 rounded-md border border-border bg-popover px-2 py-1 text-meta text-popover-foreground shadow-menu transition-colors hover:bg-hover focus-ring"
            >
              <MessageSquarePlus className="size-3" />
              Add note
            </button>
          ) : null}
          {unplaced.length > 0 ? (
            <div className="border-b border-border/40 py-1">
              <p className="px-3 pt-1 text-meta text-muted-foreground">On lines that have since changed</p>
              {unplaced.map((note) => (
                <ReviewNoteCard key={note.id} note={note} onRemove={() => onRemoveNote(note.id)} />
              ))}
            </div>
          ) : null}
          {split ? (
            rows
          ) : (
            <DiffScroller columns={columns} numbers={2} wrap={wrap}>
              {rows}
            </DiffScroller>
          )}
        </div>
      )}
    </div>
  );
});
