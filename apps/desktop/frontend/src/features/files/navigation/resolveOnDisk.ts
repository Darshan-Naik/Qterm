import type { editor, IPosition } from "monaco-editor";
import { NavResolveImport } from "../../../../wailsjs/go/main/App";
import { isTsJs } from "../lspClient";

/** The file an editor shows. path is from the checkout's root when it is in one, absolute otherwise. */
export type EditorFile = { checkout: string | null; path: string; absPath: string; root: string };

/** Where a name leads read off the disk, for a file no language server answers for. */
export async function resolveOnDisk(
  model: editor.ITextModel,
  file: EditorFile,
  at: IPosition,
): Promise<{ absPath: string; line: number; column: number } | null> {
  if (!isTsJs(model)) return null;
  const found = await NavResolveImport(
    file.checkout ?? "",
    file.path,
    model.getValue(),
    at.lineNumber,
    at.column,
  ).catch(() => null);
  return found && { absPath: found.path, line: found.line, column: found.column };
}
