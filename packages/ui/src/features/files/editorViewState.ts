import type { editor } from "monaco-editor";

// Where each file was left: scroll, cursor and folds. Only the file on screen
// has an editor, so switching tabs would otherwise start every file at its
// top. Along with it goes the last place the file was opened at, which must
// not pull the cursor back when its tab is returned to.

type Left = { view?: editor.ICodeEditorViewState | null; revealed?: string };

const MAX = 100;
const files = new Map<string, Left>();
/** The editors on screen, by their file. */
const live = new Map<string, editor.IStandaloneCodeEditor>();

function update(path: string, next: Left) {
  const merged = { ...files.get(path), ...next };
  files.delete(path);
  files.set(path, merged);
  if (files.size > MAX) files.delete(files.keys().next().value as string);
}

/**
 * Puts an editor where its file was left. The returned function, for when the
 * editor leaves the file, keeps where it is by then.
 */
export function attachView(path: string, ed: editor.IStandaloneCodeEditor): () => void {
  const view = files.get(path)?.view;
  if (view) ed.restoreViewState(view);
  live.set(path, ed);
  return () => {
    if (live.get(path) === ed) live.delete(path);
    update(path, { view: ed.saveViewState() });
  };
}

/** A file, or everything under a folder, has a new path. */
export function moveView(from: string, to: string) {
  for (const [path, left] of [...files]) {
    if (path !== from && !path.startsWith(`${from}/`)) continue;
    files.delete(path);
    files.set(to + path.slice(from.length), left);
  }
}

/** The view as text, to go along to another window. */
export const viewText = (path: string): string => {
  const view = live.get(path)?.saveViewState() ?? files.get(path)?.view;
  return view ? JSON.stringify(view) : "";
};

export function receiveView(path: string, text: string) {
  try {
    if (text) update(path, { view: JSON.parse(text) as editor.ICodeEditorViewState });
  } catch {
    /* it opens at its top */
  }
}

/** True the first time a file is asked to show this place. */
export function takeReveal(path: string, key: string): boolean {
  if (files.get(path)?.revealed === key) return false;
  update(path, { revealed: key });
  return true;
}
