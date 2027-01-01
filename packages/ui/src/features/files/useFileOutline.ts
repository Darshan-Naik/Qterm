import { useEffect, useState } from "react";
import type { editor as MonacoEditor } from "monaco-editor";
import { flatOutline, markdownOutline, outlineAt, type OutlineNode, type OutlineStep } from "@/lib/fileOutline";
import { SymbolsInText } from "../../../wailsjs/go/main/App";
import { previewKindOf } from "./fileKinds";
import { readServerOutline } from "./lspClient";

/** After a pause in typing. */
const RETYPE_MS = 400;

const NOTHING: OutlineStep[] = [];

/**
 * What the cursor is in, from the outermost in. `ready` changes when the file's
 * language server comes up, which knows more than reading the text does.
 */
export function useFileOutline(editor: MonacoEditor.IStandaloneCodeEditor | null, path: string, ready: number): OutlineStep[] {
  const [nodes, setNodes] = useState<OutlineNode[]>([]);
  const [line, setLine] = useState(1);

  useEffect(() => {
    const model = editor?.getModel();
    if (!editor || !model) return;
    let asked = 0;
    const read = async () => {
      const ticket = ++asked;
      let next: OutlineNode[];
      if (previewKindOf(path) === "markdown") next = markdownOutline(model.getValue());
      else {
        const told = await readServerOutline(model);
        if (ticket !== asked || model.isDisposed()) return;
        const text = model.getValue();
        next = told ?? flatOutline((await SymbolsInText(path, text).catch(() => null)) ?? [], model.getLineCount());
      }
      if (ticket === asked) setNodes(next);
    };
    void read();
    let typed: number | undefined;
    const subs = [
      editor.onDidChangeCursorPosition((e) => setLine(e.position.lineNumber)),
      editor.onDidChangeModelContent(() => {
        window.clearTimeout(typed);
        typed = window.setTimeout(() => void read(), RETYPE_MS);
      }),
    ];
    setLine(editor.getPosition()?.lineNumber ?? 1);
    return () => {
      asked = -1;
      window.clearTimeout(typed);
      for (const sub of subs) sub.dispose();
    };
  }, [editor, path, ready]);

  return editor ? outlineAt(nodes, line) : NOTHING;
}
