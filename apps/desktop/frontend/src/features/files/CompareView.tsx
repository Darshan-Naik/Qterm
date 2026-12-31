import "@/lib/monaco/setup";
import { useRef } from "react";
import { DiffEditor } from "@monaco-editor/react";
import type { editor as MonacoEditor } from "monaco-editor";
import { useDiffEditorDisposal } from "@/hooks/useDiffEditorDisposal";
import { useMonacoTheme } from "@/lib/monaco/setup";
import type { OpenDocument } from "./documentShelf";
import { useEditorOptions } from "./editorOptions";
import { languageOf } from "./fileKinds";
import { useFileValue } from "./useFileDocument";

/**
 * What is on disk beside what is in the editor: theirs on the left, mine on the
 * right. Laid over the editor, which keeps its place and its undo.
 */
export function CompareView({ file, theirs }: { file: OpenDocument; theirs: string }) {
  const theme = useMonacoTheme();
  const options = useEditorOptions();
  const mine = useFileValue(file, (f) => f.doc.getSnapshot().text);
  const editorRef = useRef<MonacoEditor.IStandaloneDiffEditor | null>(null);
  useDiffEditorDisposal(editorRef);

  return (
    <div className="absolute inset-0 z-10 bg-panel">
      <DiffEditor
        height="100%"
        language={languageOf(file.absPath)}
        originalModelPath={`compare-theirs:${encodeURI(file.absPath)}`}
        modifiedModelPath={`compare-mine:${encodeURI(file.absPath)}`}
        keepCurrentOriginalModel
        keepCurrentModifiedModel
        theme={theme}
        original={theirs}
        modified={mine}
        loading={null}
        onMount={(editor) => {
          editorRef.current = editor;
        }}
        options={{
          ...options,
          readOnly: true,
          renderSideBySide: true,
          useInlineViewWhenSpaceIsLimited: true,
          ignoreTrimWhitespace: false,
        }}
      />
    </div>
  );
}
