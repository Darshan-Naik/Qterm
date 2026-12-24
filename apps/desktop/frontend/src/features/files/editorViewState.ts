import type { editor } from "monaco-editor";

// Where each file was left: scroll, cursor and folds. Only the file on screen
// has an editor, so switching tabs would otherwise start every file at its
// top. Along with it goes the last place the file was opened at, which must
// not pull the cursor back when its tab is returned to.

type Left = { view?: editor.ICodeEditorViewState | null; revealed?: string };

const MAX = 100;
const files = new Map<string, Left>();

function update(path: string, next: Left) {
  const merged = { ...files.get(path), ...next };
  files.delete(path);
  files.set(path, merged);
  if (files.size > MAX) files.delete(files.keys().next().value as string);
}

export function keepView(path: string, ed: editor.IStandaloneCodeEditor) {
  update(path, { view: ed.saveViewState() });
}

export function restoreView(path: string, ed: editor.IStandaloneCodeEditor) {
  const view = files.get(path)?.view;
  if (view) ed.restoreViewState(view);
}

/** True the first time a file is asked to show this place. */
export function takeReveal(path: string, key: string): boolean {
  if (files.get(path)?.revealed === key) return false;
  update(path, { revealed: key });
  return true;
}
