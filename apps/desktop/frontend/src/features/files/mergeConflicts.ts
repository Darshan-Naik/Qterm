// Conflict blocks git leaves in a file get tinted (current, incoming) and a
// CodeLens row: Accept current, Accept incoming, Accept both. Accepting is
// an ordinary undoable edit, so the editor's dirty and save flow sees it
// like typing. Import once, before an editor mounts.
import * as monaco from "monaco-editor";
import type { editor as MonacoEditor } from "monaco-editor";
import { keptLines, mayHaveConflicts, parseConflicts, type ConflictBlock, type ConflictChoice } from "./conflictBlocks";

const ACCEPT = "qterm.mergeConflict.accept";
const DECORATE_DEBOUNCE_MS = 120;

function applyChoice(model: MonacoEditor.ITextModel, c: ConflictBlock, choice: ConflictChoice) {
  const kept = keptLines(model.getLinesContent(), c, choice);
  const eol = model.getEOL();
  const last = c.end === model.getLineCount();
  // Whole lines, markers included. Ending at the next line's start keeps the
  // surrounding line breaks; the last line has no next line.
  const range = last
    ? new monaco.Range(c.start, 1, c.end, model.getLineMaxColumn(c.end))
    : new monaco.Range(c.start, 1, c.end + 1, 1);
  let text = kept.join(eol);
  if (!last && kept.length > 0) text += eol;
  model.pushStackElement();
  model.pushEditOperations([], [{ range, text }], () => null);
  model.pushStackElement();
}

monaco.editor.registerCommand(ACCEPT, (_accessor, uri: string, start: number, choice: ConflictChoice) => {
  const model = monaco.editor.getModel(monaco.Uri.parse(uri));
  if (!model) return;
  // Re-read: edits since the lens was drawn may have moved the block.
  const block = parseConflicts(model.getLinesContent()).find((c) => c.start === start);
  if (block) applyChoice(model, block, choice);
});

const editable = (model: MonacoEditor.ITextModel) =>
  monaco.editor.getEditors().some((e) => e.getModel() === model && !e.getRawOptions().readOnly);

monaco.languages.registerCodeLensProvider("*", {
  provideCodeLenses: (model) => {
    if (!mayHaveConflicts(model.getValue()) || !editable(model)) return { lenses: [], dispose() {} };
    const uri = model.uri.toString();
    const lenses = parseConflicts(model.getLinesContent()).flatMap((c) => {
      const range = new monaco.Range(c.start, 1, c.start, 1);
      const lens = (title: string, choice: ConflictChoice) => ({
        range,
        command: { id: ACCEPT, title, arguments: [uri, c.start, choice] },
      });
      return [lens("Accept current", "current"), lens("Accept incoming", "incoming"), lens("Accept both", "both")];
    });
    return { lenses, dispose() {} };
  },
});

function lines(from: number, to: number, className: string, label?: string): MonacoEditor.IModelDeltaDecoration[] {
  if (to < from) return [];
  return [
    {
      range: new monaco.Range(from, 1, to, 1),
      options: {
        isWholeLine: true,
        className,
        after: label ? { content: label, inlineClassName: "qterm-conflict-label" } : undefined,
      },
    },
  ];
}

function decorationsFor(c: ConflictBlock): MonacoEditor.IModelDeltaDecoration[] {
  const currentEnd = (c.base ?? c.separator) - 1;
  return [
    ...lines(c.start, c.start, "qterm-conflict-current-head", "  current"),
    ...lines(c.start + 1, currentEnd, "qterm-conflict-current"),
    ...(c.base !== undefined
      ? [...lines(c.base, c.base, "qterm-conflict-base-head", "  base"), ...lines(c.base + 1, c.separator - 1, "qterm-conflict-base")]
      : []),
    ...lines(c.separator, c.separator, "qterm-conflict-separator"),
    ...lines(c.separator + 1, c.end - 1, "qterm-conflict-incoming"),
    ...lines(c.end, c.end, "qterm-conflict-incoming-head", "  incoming"),
  ];
}

function track(model: MonacoEditor.ITextModel) {
  let ids: string[] = [];
  let timer: number | null = null;
  const update = () => {
    timer = null;
    if (model.isDisposed()) return;
    const text = model.getValue();
    const next = mayHaveConflicts(text) ? parseConflicts(model.getLinesContent()).flatMap(decorationsFor) : [];
    if (next.length === 0 && ids.length === 0) return;
    ids = model.deltaDecorations(ids, next);
  };
  update();
  const sub = model.onDidChangeContent(() => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(update, DECORATE_DEBOUNCE_MS);
  });
  model.onWillDispose(() => {
    if (timer !== null) window.clearTimeout(timer);
    sub.dispose();
  });
}

monaco.editor.getModels().forEach(track);
monaco.editor.onDidCreateModel(track);

// Tints from the theme's own tokens: current is the success colour,
// incoming the primary.
const style = document.createElement("style");
style.textContent = `
.qterm-conflict-current { background: color-mix(in oklab, var(--status-success) 14%, transparent); }
.qterm-conflict-current-head { background: color-mix(in oklab, var(--status-success) 28%, transparent); }
.qterm-conflict-incoming { background: color-mix(in oklab, var(--primary) 14%, transparent); }
.qterm-conflict-incoming-head { background: color-mix(in oklab, var(--primary) 28%, transparent); }
.qterm-conflict-base { background: color-mix(in oklab, var(--muted-foreground) 10%, transparent); }
.qterm-conflict-base-head { background: color-mix(in oklab, var(--muted-foreground) 20%, transparent); }
.qterm-conflict-separator { background: color-mix(in oklab, var(--muted-foreground) 20%, transparent); }
.qterm-conflict-label { color: var(--muted-foreground); font-style: italic; }
`;
document.head.appendChild(style);
