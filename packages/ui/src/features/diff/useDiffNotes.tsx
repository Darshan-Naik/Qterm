import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { editor } from "monaco-editor";
import { ReviewNoteBox } from "@/features/review/ReviewNoteBox";
import { MAX_QUOTED_LINES, noteLines, type ReviewNote, type ReviewNoteSide } from "@/features/review/reviewNotes";

export type DiffNote = Pick<ReviewNote, "line" | "endLine" | "side" | "text" | "codeSnippet">;
export type DiffNotedRange = Pick<ReviewNote, "line" | "endLine" | "side">;

// Monaco's enums by value, so its code isn't needed for them:
// MouseTargetType.GUTTER_GLYPH_MARGIN, ContentWidgetPositionPreference.BELOW and ABOVE.
const GUTTER_GLYPH_MARGIN = 2;
const BELOW_THEN_ABOVE = [2, 1];
const NOTE_WIDGET_ID = "qterm.diff-review-note-draft";

type Draft = { note: Omit<DiffNote, "text">; pane: editor.ICodeEditor; node: HTMLDivElement };
type Pane = { side: ReviewNoteSide; marks: editor.IEditorDecorationsCollection };

const wholeLines = (from: number, to: number) => ({
  startLineNumber: from,
  startColumn: 1,
  endLineNumber: to,
  endColumn: 1,
});

/** The lines a click on the gutter means: the selection around it, else the one clicked. */
function linesAt(pane: editor.ICodeEditor, line: number): [from: number, to: number] {
  const picked = pane.getSelection();
  if (!picked || picked.isEmpty()) return [line, line];
  // Selected to the start of a line, that line isn't in it.
  const last = picked.endColumn === 1 && picked.endLineNumber > picked.startLineNumber ? picked.endLineNumber - 1 : picked.endLineNumber;
  return line >= picked.startLineNumber && line <= last ? [picked.startLineNumber, last] : [line, line];
}

/**
 * Review notes in an editor showing a diff: a "+" follows the pointer down the
 * gutter and opens a box under its line, and lines with a note are marked.
 * `attach` each pane as it mounts, and render `box`.
 */
export function useDiffNotes({
  noted,
  onAdd,
}: {
  noted?: readonly DiffNotedRange[];
  onAdd?: (note: DiffNote) => void;
}): { attach: (pane: editor.ICodeEditor, side: ReviewNoteSide) => void; box: ReactNode } {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [panes, setPanes] = useState<readonly Pane[]>([]);
  const enabled = useRef(!!onAdd);
  enabled.current = !!onAdd;

  const attach = useCallback((pane: editor.ICodeEditor, side: ReviewNoteSide) => {
    const own: Pane = { side, marks: pane.createDecorationsCollection() };
    setPanes((cur) => [...cur, own]);
    pane.onDidDispose(() => setPanes((cur) => cur.filter((p) => p !== own)));

    const hover = pane.createDecorationsCollection();
    let shownAt: number | null = null;
    const showAt = (line: number | null) => {
      const next = enabled.current ? line : null;
      if (next === shownAt) return;
      shownAt = next;
      hover.set(next === null ? [] : [{ range: wholeLines(next, next), options: { glyphMarginClassName: "diff-note-add" } }]);
    };
    pane.onMouseMove((event) => showAt(event.target.position?.lineNumber ?? null));
    pane.onMouseLeave(() => showAt(null));
    pane.onMouseDown((event) => {
      const model = pane.getModel();
      const clicked = event.target.position?.lineNumber;
      if (!enabled.current || !model || !clicked || event.target.type !== GUTTER_GLYPH_MARGIN) return;
      const [line, last] = linesAt(pane, clicked);
      const quoted = Math.min(last, line + MAX_QUOTED_LINES - 1);
      setDraft({
        note: {
          side,
          line,
          endLine: last > line ? last : undefined,
          codeSnippet: model.getValueInRange({ ...wholeLines(line, quoted), endColumn: model.getLineMaxColumn(quoted) }),
        },
        pane,
        node: document.createElement("div"),
      });
    });
  }, []);

  useEffect(() => {
    for (const { side, marks } of panes) {
      marks.set(
        (noted ?? [])
          .filter((r) => r.side === side)
          .map((r) => ({
            range: wholeLines(r.line, r.endLine ?? r.line),
            options: { isWholeLine: true, className: "diff-noted-line", linesDecorationsClassName: "diff-noted-mark" },
          }))
      );
    }
  }, [panes, noted]);

  useEffect(() => {
    if (!draft) return;
    const { pane, node, note } = draft;
    const widget: editor.IContentWidget = {
      getId: () => NOTE_WIDGET_ID,
      getDomNode: () => node,
      getPosition: () => ({
        position: { lineNumber: note.endLine ?? note.line, column: 1 },
        preference: BELOW_THEN_ABOVE,
      }),
    };
    pane.addContentWidget(widget);
    // The box goes with its pane.
    const gone = pane.onDidDispose(() => setDraft(null));
    return () => {
      gone.dispose();
      try {
        pane.removeContentWidget(widget);
      } catch {
        // The editor went first.
      }
    };
  }, [draft]);

  const box =
    draft && onAdd
      ? createPortal(
          <ReviewNoteBox
            label={noteLines(draft.note)}
            className="w-80 max-w-[78vw]"
            onSave={(text) => {
              onAdd({ ...draft.note, text });
              setDraft(null);
            }}
            onCancel={() => setDraft(null)}
          />,
          draft.node
        )
      : null;
  return { attach, box };
}
