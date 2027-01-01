import "@/lib/monaco/setup";
import "./mergeConflicts";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import { editor as monacoEditor, KeyCode, KeyMod, Uri, type editor as MonacoEditor } from "monaco-editor";
import { useMonacoTheme } from "@/lib/monaco/setup";
import type { TabReveal } from "@/store/types";
import { onDocumentGone } from "./documents";
import type { OpenDocument } from "./documentShelf";
import { useEditorOptions } from "./editorOptions";
import { attachView, takeReveal } from "./editorViewState";
import { toggleLineBlame, useLineBlameEnabled } from "./fileBlamePref";
import type { FileGitTarget } from "./fileGitTarget";
import { languageOf } from "./fileKinds";
import { attachLsp } from "./lspClient";
import { attachNavigation } from "./navigation/editorNavigation";
import { useBlameNote } from "./useBlameNote";
import { useEditorText } from "./useEditorText";
import type { FileCheckout } from "./useFileCheckout";
import { useFileValue } from "./useFileDocument";
import { useLineNotes } from "./useLineNotes";
import { editorWordWrap } from "./wordWrapPref";
import { isDirty } from "@/lib/textDocument";

// A file's model outlives its editor, and with it what can be undone. It goes
// when the file is let go of.
onDocumentGone((absPath) => monacoEditor.getModel(Uri.file(absPath))?.dispose());

type CodeEditorInstance = MonacoEditor.IStandaloneCodeEditor;

/** What the language server says of the file, for the bar above it. */
export type ServerNews = { installing: string; issues: number; ready: number };
export const NO_NEWS: ServerNews = { installing: "", issues: 0, ready: 0 };

/** A file's text in the editor. Mounted once the text is there; one per file. */
export function CodeEditor({
  file,
  path,
  absPath,
  projectId,
  projectPath,
  checkout,
  gitTarget,
  reveal,
  onEditor,
  onServer,
  onSave,
  onHistory,
}: {
  file: OpenDocument;
  /** From the project, or absolute for a file in none. */
  path: string;
  absPath: string;
  /** Null for a file in no project, or in a worktree of one: extensions name files by project. */
  projectId: string | null;
  projectPath: string;
  checkout: FileCheckout | null;
  gitTarget: FileGitTarget | null;
  reveal: TabReveal | undefined;
  onEditor: (editor: CodeEditorInstance | null) => void;
  onServer: (change: (news: ServerNews) => ServerNews) => void;
  onSave: () => void;
  onHistory: () => void;
}) {
  const theme = useMonacoTheme();
  const options = useEditorOptions();
  const wordWrap = editorWordWrap.useValue();
  const blameOn = useLineBlameEnabled();
  const [editor, setEditor] = useState<CodeEditorInstance | null>(null);
  const [initialText] = useState(() => file.doc.getSnapshot().text);
  const dirty = useFileValue(file, (f) => isDirty(f.doc.getSnapshot()));
  const read = useFileValue(file, (f) => f.reads().text);
  const latest = useRef({ onSave, onHistory });
  latest.current = { onSave, onHistory };

  // First of these: the rest find the file's text in place.
  useEditorText(editor, file);

  // Back to where the file was left, and kept as the editor goes.
  useLayoutEffect(() => (editor ? attachView(absPath, editor) : undefined), [editor, absPath]);

  useEffect(() => {
    onEditor(editor);
    return () => onEditor(null);
  }, [editor, onEditor]);

  useEffect(() => {
    if (!editor || !checkout) return;
    const sub = attachLsp({
      editor,
      checkout: checkout.id,
      relPath: checkout.path,
      onInstalling: (installing) => onServer((news) => ({ ...news, installing })),
      onReady: () => onServer((news) => ({ ...news, ready: news.ready + 1 })),
      onDiagnostics: (issues) => onServer((news) => ({ ...news, issues })),
    });
    return () => {
      sub.dispose();
      onServer(() => NO_NEWS);
    };
  }, [editor, checkout, onServer]);

  // A file outside any project has no language server, but its imports can
  // still be followed.
  useEffect(() => {
    if (!editor) return;
    const sub = attachNavigation(editor, {
      checkout: checkout?.id ?? null,
      path: checkout?.path ?? absPath,
      absPath,
      root: checkout?.root ?? projectPath,
    });
    return () => sub.dispose();
  }, [editor, checkout, absPath, projectPath]);

  useEffect(() => {
    if (!editor || !reveal) return;
    if (!takeReveal(absPath, `${reveal.line}:${reveal.column ?? 1}:${reveal.token ?? ""}`)) return;
    const at = { lineNumber: Math.max(1, reveal.line), column: Math.max(1, reveal.column ?? 1) };
    // Created hidden, it doesn't know its height yet, which centring needs.
    editor.layout();
    editor.setPosition(at);
    editor.revealPositionInCenter(at);
    editor.focus();
  }, [editor, absPath, reveal]);

  const blameTarget = blameOn ? gitTarget : null;
  useBlameNote({ editor, target: blameTarget, version: read?.version ?? "", dirty });
  // The end of the line holds one note: the app's own blame, while that is on.
  useLineNotes({ editor, projectId, path, version: read?.mtimeMs ?? 0, dirty, held: blameTarget !== null });

  const onMount: OnMount = (mounted) => {
    // Actions, not commands: a command's keys reach whichever editor was made
    // last, which with files side by side is another file.
    mounted.addAction({
      id: "qterm.save",
      label: "Save",
      keybindings: [KeyMod.CtrlCmd | KeyCode.KeyS],
      run: () => latest.current.onSave(),
    });
    mounted.addAction({
      id: "qterm.wordWrap",
      label: "Toggle word wrap",
      keybindings: [KeyMod.Alt | KeyCode.KeyZ],
      run: () => editorWordWrap.toggle(),
    });
    mounted.addAction({
      id: "qterm.toggleBlame",
      label: "Toggle git blame",
      contextMenuGroupId: "navigation",
      contextMenuOrder: 90,
      run: () => toggleLineBlame(),
    });
    mounted.addAction({
      id: "qterm.fileHistory",
      label: "File history",
      contextMenuGroupId: "navigation",
      contextMenuOrder: 91,
      run: () => latest.current.onHistory(),
    });
    setEditor(mounted);
  };

  return (
    <Editor
      height="100%"
      path={Uri.file(absPath).toString()}
      language={languageOf(path)}
      theme={theme}
      defaultValue={initialText}
      keepCurrentModel
      saveViewState={false}
      loading={null}
      onMount={onMount}
      options={{
        ...options,
        tabSize: 2,
        wordWrap: wordWrap ? "on" : "off",
        smoothScrolling: true,
        cursorBlinking: "smooth",
        padding: { top: 8, bottom: 8 },
        multiCursorModifier: "alt",
      }}
    />
  );
}
