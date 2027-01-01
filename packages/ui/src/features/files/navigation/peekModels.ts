import * as monaco from "monaco-editor";
import { FsReadAbsolute } from "../../../../wailsjs/go/main/App";
import { documents } from "../documents";
import { languageOf } from "../fileKinds";

// The editor's own references view, its peek and the preview over a link all
// read a place from its file's model, and have nothing to show for a file that
// isn't open. So the files a search leads to get one, for a while.

const MAX_MODELS = 40;
const MAX_CHARS = 512 * 1024;
/** Asked for again within this, a file isn't read again. */
const FRESH_MS = 3_000;

/** When each was read, by path; the one asked for longest ago is first. */
const readAt = new Map<string, number>();

const modelOf = (absPath: string) => monaco.editor.getModel(monaco.Uri.file(absPath));

async function load(absPath: string): Promise<void> {
  const last = readAt.get(absPath);
  readAt.delete(absPath);
  readAt.set(absPath, last ?? 0);
  if (last && modelOf(absPath) && Date.now() - last < FRESH_MS) return;
  const read = await FsReadAbsolute(absPath).catch(() => null);
  // An editor may have come up for it meanwhile, and has it from here on.
  if (documents.has(absPath) || !readAt.has(absPath)) return;
  const text = read?.kind === "text" ? (read.content ?? "") : null;
  if (text === null || text.length > MAX_CHARS) return;
  const model = modelOf(absPath);
  if (!model) monaco.editor.createModel(text, languageOf(absPath), monaco.Uri.file(absPath));
  else if (model.getValue() !== text) model.setValue(text);
  readAt.set(absPath, Date.now());
}

/** Gives the files at these paths a model to be shown from. */
export async function loadPeekModels(absPaths: readonly string[]): Promise<void> {
  const wanted = [...new Set(absPaths)].filter((path) => !documents.has(path)).slice(0, MAX_MODELS);
  await Promise.all(wanted.map(load));
  for (const path of [...readAt.keys()].slice(0, Math.max(0, readAt.size - MAX_MODELS))) {
    readAt.delete(path);
    if (!documents.has(path)) modelOf(path)?.dispose();
  }
}
