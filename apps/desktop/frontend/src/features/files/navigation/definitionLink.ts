// A name under the pointer turns into a link while Cmd is held, when it leads
// somewhere, and a click on it follows it.
import * as monaco from "monaco-editor";
import { normalizeLocations, toLspPosition, toMonacoRange } from "../lspConvert";
import { askServer, serverIsLive } from "../lspClient";
import { resolveOnDisk, type EditorFile } from "./resolveOnDisk";

type Editor = monaco.editor.IStandaloneCodeEditor;
type LinkResult = { originSelectionRange?: Parameters<typeof toMonacoRange>[0] };

// Ctrl+click is the context menu on a Mac.
const MAC = typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform);
const linkKey = (e: { metaKey: boolean; ctrlKey: boolean }) => (MAC ? e.metaKey : e.ctrlKey);
const LINK_KEY_CODE = MAC ? monaco.KeyCode.Meta : monaco.KeyCode.Ctrl;

/** The text that would be followed from a place, or null when it leads nowhere. */
async function linkRange(
  model: monaco.editor.ITextModel,
  file: EditorFile,
  at: monaco.Position,
): Promise<monaco.IRange | null> {
  const word = model.getWordAtPosition(at);
  const wordRange = word && {
    startLineNumber: at.lineNumber,
    endLineNumber: at.lineNumber,
    startColumn: word.startColumn,
    endColumn: word.endColumn,
  };
  if (serverIsLive(model)) {
    const answer = await askServer(model, "textDocument/definition", { position: toLspPosition(at) });
    if (answer.ok && normalizeLocations(answer.result).length > 0) {
      const first = (Array.isArray(answer.result) ? answer.result[0] : answer.result) as LinkResult;
      // Covers the whole of an import's path, where a word is only part of it.
      return first.originSelectionRange ? toMonacoRange(first.originSelectionRange) : wordRange;
    }
  }
  return wordRange && (await resolveOnDisk(model, file, at)) ? wordRange : null;
}

export function attachDefinitionLink(
  editor: Editor,
  file: EditorFile,
  follow: (at: monaco.IPosition) => void,
): monaco.IDisposable {
  const underline = editor.createDecorationsCollection();
  let lookup = 0;
  let shown = "";
  let pressed: monaco.IPosition | null = null;

  const clear = () => {
    lookup++;
    shown = "";
    if (underline.length > 0) underline.clear();
  };

  const onMove = (e: monaco.editor.IEditorMouseEvent) => {
    const model = editor.getModel();
    const at = e.target.position;
    if (!linkKey(e.event) || !at || !model || e.target.type !== monaco.editor.MouseTargetType.CONTENT_TEXT) {
      if (shown) clear();
      return;
    }
    const word = model.getWordAtPosition(at);
    const token = `${at.lineNumber}:${word ? word.startColumn : at.column}`;
    if (token === shown) return;
    clear();
    shown = token;
    const ticket = lookup;
    void linkRange(model, file, at)
      .catch(() => null)
      .then((range) => {
        if (ticket !== lookup || !range || model.isDisposed()) return;
        underline.set([
          {
            range,
            options: {
              inlineClassName: "qterm-link-underline",
              stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
            },
          },
        ]);
      });
  };

  const placeOf = (e: monaco.editor.IEditorMouseEvent) =>
    e.target.type === monaco.editor.MouseTargetType.CONTENT_TEXT ? e.target.position : null;

  const subs = [
    editor.onMouseMove(onMove),
    editor.onMouseLeave(clear),
    editor.onKeyUp((e) => {
      if (e.keyCode === LINK_KEY_CODE) clear();
    }),
    editor.onDidBlurEditorWidget(() => {
      pressed = null;
      clear();
    }),
    editor.onMouseDown((e) => {
      pressed = linkKey(e.event) && e.event.leftButton ? placeOf(e) : null;
    }),
    editor.onMouseUp((e) => {
      const from = pressed;
      const to = placeOf(e);
      pressed = null;
      // A drag selects instead.
      if (!from || !to || from.lineNumber !== to.lineNumber || !editor.getSelection()?.isEmpty()) return;
      clear();
      follow(to);
    }),
  ];
  return {
    dispose() {
      for (const s of subs) s.dispose();
      clear();
    },
  };
}
