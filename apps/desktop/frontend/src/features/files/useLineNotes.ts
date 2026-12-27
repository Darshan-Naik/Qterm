import { useEffect } from "react";
import type { editor as MonacoEditor } from "monaco-editor";
import { AppExtensionLineNote } from "@/features/extensions/api";
import { useLineNotesOn, useLineNotesRefresh } from "@/features/extensions/lineNotes";

// A note after the line the cursor is on, written by an extension
// (contributes.editor.lineNotes), with more on hover. Extensions read the
// file as it is on disk, so the note is held back while the buffer has
// unsaved edits, and asked again after each save.

const ASK_DELAY_MS = 60;

type TLineNotesArgs = {
  editor: MonacoEditor.IStandaloneCodeEditor | null;
  /** Bumped on each editor mount. */
  editorGen: number;
  projectId: string | null;
  path: string | null;
  /** Changes when the file on disk does (its modified time). */
  version: number;
  dirty: boolean;
  /** Something else is written at the end of the line. */
  held: boolean;
};

export function useLineNotes({ editor, editorGen, projectId, path, version, dirty, held }: TLineNotesArgs): void {
  const enabled = useLineNotesOn();
  const refresh = useLineNotesRefresh();

  useEffect(() => {
    if (!editor || !enabled || held || !projectId || !path || dirty) return;
    const decorations = editor.createDecorationsCollection();
    let asked = 0;
    let lastLine = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const ask = () => {
      const line = editor.getPosition()?.lineNumber ?? 0;
      lastLine = line;
      const ticket = ++asked;
      if (!line) {
        decorations.clear();
        return;
      }
      void AppExtensionLineNote(projectId, path, line, version)
        .then((note) => {
          if (ticket !== asked) return;
          const model = editor.getModel();
          if (!note || !model || line > model.getLineCount()) {
            decorations.clear();
            return;
          }
          const column = model.getLineMaxColumn(line);
          decorations.set([
            {
              range: { startLineNumber: line, startColumn: column, endLineNumber: line, endColumn: column },
              options: {
                after: { content: `    ${note.text}`, inlineClassName: "line-ext-note" },
                // The extension's markdown, untrusted: links open, nothing runs.
                hoverMessage: note.hover ? { value: note.hover } : undefined,
                showIfCollapsed: true,
              },
            },
          ]);
        })
        .catch(() => {
          if (ticket === asked) decorations.clear();
        });
    };

    ask();
    const sub = editor.onDidChangeCursorPosition(({ position }) => {
      if (position.lineNumber === lastLine) return;
      lastLine = position.lineNumber;
      // The note belongs to the line just left.
      asked += 1;
      decorations.clear();
      clearTimeout(timer);
      timer = setTimeout(ask, ASK_DELAY_MS);
    });
    return () => {
      asked += 1;
      clearTimeout(timer);
      sub.dispose();
      try {
        decorations.clear();
      } catch {
        /* editor already disposed */
      }
    };
  }, [editor, editorGen, enabled, projectId, path, version, dirty, held, refresh]);
}
