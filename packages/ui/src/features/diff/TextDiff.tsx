import type { RefObject } from "react";
import { DiffEditor, type DiffEditorProps } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { useDiffEditorDisposal } from "@/hooks/useDiffEditorDisposal";

/** Monaco's diff editor, which lets go of its texts when it leaves the page. */
export function TextDiff({
  editorRef,
  onMount,
  ...props
}: Omit<DiffEditorProps, "onMount"> & {
  editorRef: RefObject<editor.IStandaloneDiffEditor | null>;
  onMount: (diff: editor.IStandaloneDiffEditor) => void;
}) {
  useDiffEditorDisposal(editorRef);
  return (
    <DiffEditor
      height="100%"
      {...props}
      keepCurrentOriginalModel
      keepCurrentModifiedModel
      onMount={(diff) => {
        editorRef.current = diff;
        onMount(diff);
      }}
    />
  );
}
