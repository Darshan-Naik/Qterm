import { useCallback, useRef } from "react";
import Editor from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { Trash2 } from "lucide-react";

/**
 * A deleted file as it was, every line of it marked gone. Compared with nothing
 * the diff editor would draw an empty line as added.
 */
export function DeletedFileView({
  text,
  language,
  theme,
  modelPath,
  options,
  onMount,
}: {
  text: string;
  language: string;
  theme: string;
  modelPath: string;
  options: editor.IStandaloneEditorConstructionOptions;
  onMount: (pane: editor.IStandaloneCodeEditor) => void;
}) {
  const marks = useRef<editor.IEditorDecorationsCollection | null>(null);
  const markAll = useCallback((pane: editor.IStandaloneCodeEditor) => {
    marks.current?.set([
      {
        range: { startLineNumber: 1, startColumn: 1, endLineNumber: pane.getModel()?.getLineCount() ?? 1, endColumn: 1 },
        options: { isWholeLine: true, className: "diff-row-del" },
      },
    ]);
  }, []);
  return (
    <div className="flex h-full flex-col">
      <p className="flex shrink-0 items-center gap-1.5 border-b border-border/40 bg-status-error/10 px-3 py-1 text-meta font-medium text-git-deleted">
        <Trash2 className="size-3.5" />
        File deleted
      </p>
      <div className="min-h-0 flex-1">
        <Editor
          height="100%"
          language={language}
          theme={theme}
          path={modelPath}
          value={text}
          options={options}
          onMount={(pane) => {
            marks.current = pane.createDecorationsCollection();
            markAll(pane);
            pane.onDidChangeModelContent(() => markAll(pane));
            onMount(pane);
          }}
        />
      </div>
    </div>
  );
}
