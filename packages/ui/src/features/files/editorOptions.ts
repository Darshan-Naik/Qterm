import type { editor as MonacoEditor } from "monaco-editor";
import { useUI } from "@/store/ui";

const MIN_SIZE = 11;
const MAX_SIZE = 18;
const DEFAULT_SIZE = 13;

/** How text looks in the editor and beside it, at the size set for terminals and code. */
export function useEditorOptions(): MonacoEditor.IEditorOptions {
  const size = useUI((s) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(s.fontSize || DEFAULT_SIZE))));
  return {
    fontFamily: "SF Mono, JetBrains Mono, Menlo, monospace",
    fontSize: size,
    lineHeight: Math.round(size * 1.55),
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    renderWhitespace: "selection",
    automaticLayout: true,
  };
}
