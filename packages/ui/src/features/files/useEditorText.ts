import { useLayoutEffect } from "react";
import type { editor as MonacoEditor } from "monaco-editor";
import { changedSpan } from "@/lib/textSpan";
import type { OpenDocument } from "./documentShelf";

/** With its byte order mark, which the editor hides but the file keeps. */
const textOf = (model: MonacoEditor.ITextModel) => model.getValue(undefined, true);

/**
 * Keeps an editor and its file's document the same. What is typed goes to the
 * document; what changed on disk is put in by replacing only what differs, so
 * the cursor, the scroll and undo stay where they were.
 */
export function useEditorText(editor: MonacoEditor.IStandaloneCodeEditor | null, { doc }: OpenDocument) {
  useLayoutEffect(() => {
    const model = editor?.getModel();
    if (!editor || !model) return;
    let following = false;
    /** The document's text the editor shows, and how the editor writes it: one kind of line break throughout. */
    let shown = { doc: "", editor: "" };

    const follow = () => {
      const { loaded, text } = doc.getSnapshot();
      if (!loaded || text === shown.doc || model.isDisposed()) return;
      const now = textOf(model);
      const eol = model.getEOL();
      const wanted = text === now ? text : text.replace(/\r\n|\r|\n/g, eol);
      shown = { doc: text, editor: wanted };
      const span = changedSpan(now, wanted);
      if (!span) return;
      const start = model.getPositionAt(span.start);
      const end = model.getPositionAt(span.end);
      following = true;
      try {
        editor.pushUndoStop();
        editor.executeEdits("disk", [
          {
            range: {
              startLineNumber: start.lineNumber,
              startColumn: start.column,
              endLineNumber: end.lineNumber,
              endColumn: end.column,
            },
            text: span.text,
          },
        ]);
        editor.pushUndoStop();
      } finally {
        following = false;
      }
    };

    /** As last on disk, in the editor's line breaks: typing back to it leaves nothing unsaved. */
    let clean = { doc: "", editor: "" };
    const typed = () => {
      if (following) return;
      const text = textOf(model);
      const { saved } = doc.getSnapshot();
      if (clean.doc !== saved) clean = { doc: saved, editor: saved.replace(/\r\n|\r|\n/g, model.getEOL()) };
      const next = text === clean.editor ? clean.doc : text;
      shown = { doc: next, editor: text };
      doc.edit(next);
    };

    follow();
    const edits = model.onDidChangeContent(typed);
    const stop = doc.subscribe(follow);
    return () => {
      edits.dispose();
      stop();
    };
  }, [editor, doc]);
}
