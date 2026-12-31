import type { editor } from "monaco-editor";

// Where each diff was left, by its tab. Only the one in front has an editor, so
// switching tabs would otherwise start every diff at its top.

const MAX = 100;
const views = new Map<string, editor.IDiffEditorViewState>();

export function keepDiffView(tabId: string, diff: editor.IStandaloneDiffEditor | null) {
  const view = diff?.saveViewState();
  if (!view) return;
  views.delete(tabId);
  views.set(tabId, view);
  if (views.size > MAX) views.delete(views.keys().next().value as string);
}

/** Puts a diff back where it was. The gaps opposite added lines come a moment later, so once more then. */
export function restoreDiffView(tabId: string, diff: editor.IStandaloneDiffEditor) {
  const view = views.get(tabId);
  if (!view) return;
  diff.restoreViewState(view);
  const once = diff.onDidUpdateDiff(() => {
    once.dispose();
    diff.restoreViewState(view);
  });
}
