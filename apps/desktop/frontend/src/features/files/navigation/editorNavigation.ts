// Going from a name in the editor to where it lives, and to everywhere it is
// used. A definition that is only a lazy wrapper is followed to the component
// it loads, one the cursor is already on turns into a search for its usages,
// and TypeScript and JavaScript still work without a language server.
import * as monaco from "monaco-editor";
import { toast } from "sonner";
import { NavFollowLazy, NavSnippets } from "../../../../wailsjs/go/main/App";
import { fileUriToPath, normalizeLocations, toLspPosition, toMonacoRange } from "../lspConvert";
import { askServer, isTsJs, serverIsLive } from "../lspClient";
import { openAbsoluteFile } from "../open";
import { takeUnsaved } from "../unsaved";
import { attachDefinitionLink } from "./definitionLink";
import { importsOf } from "./fileUsages";
import { resolveOnDisk, type EditorFile } from "./resolveOnDisk";
import {
  containsPlace,
  isDefaultExport,
  isInImport,
  isLazyLine,
  labelIn,
  mergeUsages,
  onlyUsage,
  splitUsages,
  type Usage,
  type UsageKind,
} from "./usages";
import { showUsages } from "./usagesStore";

type Editor = monaco.editor.IStandaloneCodeEditor;
type Place = { absPath: string; range: monaco.IRange; kind?: UsageKind };

/** More places than this and the list is no use anyway; reading their lines would only be slow. */
const MAX_PLACES = 2000;

const wordAt = (model: monaco.editor.ITextModel, at: monaco.IPosition) => model.getWordAtPosition(at)?.word ?? "";

/** The server's places for a method, leaving out what isn't a file (a class inside a jar). */
function placesOf(result: unknown): Place[] {
  return normalizeLocations(result)
    .filter((l) => l.uri.startsWith("file://"))
    .slice(0, MAX_PLACES)
    .map((l) => ({ absPath: fileUriToPath(l.uri), range: toMonacoRange(l.range) }));
}

function jump(editor: Editor, file: EditorFile, to: { absPath: string; line: number; column: number }) {
  if (to.absPath !== file.absPath) {
    openAbsoluteFile(to.absPath, to.line, to.column);
    return;
  }
  const at = { lineNumber: to.line, column: to.column };
  editor.setPosition(at);
  editor.revealPositionInCenter(at);
  editor.focus();
}

/** Reads each place's line, from the editor for the file on screen and from disk for the rest. */
async function describe(model: monaco.editor.ITextModel, file: EditorFile, places: Place[]): Promise<Usage[]> {
  const elsewhere = places.filter((p) => p.absPath !== file.absPath);
  const read =
    elsewhere.length > 0
      ? ((await NavSnippets(elsewhere.map((p) => ({ path: p.absPath, line: p.range.startLineNumber }))).catch(
          () => null,
        )) ?? [])
      : [];
  const snippets = new Map(elsewhere.map((p, i) => [p, read[i]]));
  return places.map((p) => {
    const { startLineNumber: line, startColumn, endLineNumber, endColumn } = p.range;
    let snippet = snippets.get(p);
    if (p.absPath === file.absPath && !model.isDisposed() && line <= model.getLineCount()) {
      const raw = model.getLineContent(line);
      const text = raw.trimStart();
      snippet = { text: text.trimEnd(), indent: raw.length - text.length };
    }
    const text = snippet?.text ?? "";
    return {
      absPath: p.absPath,
      label: labelIn(file.root, p.absPath),
      line,
      column: startColumn,
      endColumn: endLineNumber === line ? endColumn : undefined,
      text,
      indent: snippet?.indent ?? 0,
      kind: p.kind ?? (isLazyLine(text) ? "lazy" : "reference"),
    };
  });
}

const serverMissing = (error: string) =>
  toast.error("Language server not available", { description: error || undefined });

async function findUsages(
  editor: Editor,
  file: EditorFile,
  at: monaco.IPosition,
  opts: { jumpIfSingle: boolean; declaration?: monaco.IRange },
) {
  const model = editor.getModel();
  if (!model) return;
  const name = wordAt(model, at);
  const loadedByFile =
    file.projectId !== null && isTsJs(model) && isDefaultExport(model.getValue(), model.getLineContent(at.lineNumber), name);
  const [answer, loads] = await Promise.all([
    askServer(model, "textDocument/references", {
      position: toLspPosition(at),
      context: { includeDeclaration: true },
    }),
    loadedByFile ? importsOf(file.projectId!, file.root, file.path, serverIsLive(model)) : [],
  ]);
  if (!answer.ok && loads.length === 0) {
    serverMissing(answer.error);
    return;
  }
  const places = answer.ok ? placesOf(answer.result) : [];
  for (const p of places) {
    if (opts.declaration && p.absPath === file.absPath && p.range.startLineNumber === opts.declaration.startLineNumber) {
      p.kind = "declaration";
    }
  }
  const all = mergeUsages(await describe(model, file, places), loads);
  const { usages, own } = splitUsages(all, { absPath: file.absPath, line: at.lineNumber });
  if (usages.length === 0) {
    toast.info(name ? `No usages of ${name}` : "No usages");
    return;
  }
  const only = opts.jumpIfSingle ? onlyUsage(usages) : null;
  if (only) jump(editor, file, only);
  else showUsages("usages", name, [...usages, ...own]);
}

async function goToDefinition(editor: Editor, file: EditorFile, at: monaco.IPosition, opts: { quiet: boolean }) {
  const model = editor.getModel();
  if (!model) return;
  // While the server starts (it may be installing), the disk answers at once.
  if (!serverIsLive(model)) {
    const onDisk = await resolveOnDisk(model, file, at);
    if (onDisk) {
      jump(editor, file, onDisk);
      return;
    }
  }
  const answer = await askServer(model, "textDocument/definition", { position: toLspPosition(at) });
  if (editor.getModel() !== model || model.isDisposed()) return;
  const places = answer.ok ? placesOf(answer.result) : [];
  if (places.length === 0) {
    const onDisk = await resolveOnDisk(model, file, at);
    if (onDisk) jump(editor, file, onDisk);
    else if (opts.quiet) return;
    else if (!answer.ok) serverMissing(answer.error);
    else {
      const name = wordAt(model, at);
      toast.info(name ? `No definition of ${name}` : "No definition here");
    }
    return;
  }
  if (places.length > 1) {
    showUsages("definitions", wordAt(model, at), await describe(model, file, places));
    return;
  }

  const [{ absPath, range }] = places;
  // While the server is still reading the project it knows only this file, and
  // stops at the import. The disk knows where that leads.
  if (absPath === file.absPath && isTsJs(model) && isInImport(model.getLinesContent(), range.startLineNumber - 1)) {
    const onDisk = await resolveOnDisk(model, file, at);
    if (onDisk) {
      jump(editor, file, onDisk);
      return;
    }
  }
  if (absPath === file.absPath && containsPlace(range, at)) {
    await findUsages(editor, file, at, { jumpIfSingle: true, declaration: range });
    return;
  }
  let to = { absPath, line: range.startLineNumber, column: range.startColumn };
  if (file.projectId !== null && isTsJs(model)) {
    const unsaved = absPath === file.absPath ? model.getValue() : (takeUnsaved(absPath) ?? null);
    const lazy = await NavFollowLazy(
      file.projectId,
      { path: absPath, line: to.line, column: to.column },
      unsaved,
    ).catch(() => null);
    if (lazy) to = { absPath: lazy.path, line: lazy.line, column: lazy.column };
  }
  jump(editor, file, to);
}

/** Languages whose names can be followed: the ones a server here takes. */
const LANGUAGES = new Set(["typescript", "javascript", "go", "java"]);

/** Adds Go to Definition and Find Usages to an editor, by key, menu and click. */
export function attachNavigation(editor: Editor, file: EditorFile): monaco.IDisposable {
  const model = editor.getModel();
  if (!model || !LANGUAGES.has(model.getLanguageId())) return { dispose() {} };
  const run = (work: Promise<void>) => void work.catch((e) => toast.error("Could not follow it", { description: String(e) }));
  const subs = [
    editor.addAction({
      id: "qterm.goToDefinition",
      label: "Go to Definition",
      keybindings: [monaco.KeyCode.F12],
      contextMenuGroupId: "navigation",
      contextMenuOrder: 1.1,
      run: () => {
        const at = editor.getPosition();
        if (at) run(goToDefinition(editor, file, at, { quiet: false }));
      },
    }),
    editor.addAction({
      id: "qterm.findUsages",
      label: "Find Usages",
      keybindings: [monaco.KeyMod.Shift | monaco.KeyCode.F12, monaco.KeyMod.Alt | monaco.KeyCode.F7],
      contextMenuGroupId: "navigation",
      contextMenuOrder: 1.2,
      run: () => {
        const at = editor.getPosition();
        if (at) run(findUsages(editor, file, at, { jumpIfSingle: false }));
      },
    }),
    attachDefinitionLink(editor, file, (at) => run(goToDefinition(editor, file, at, { quiet: true }))),
  ];
  return { dispose: () => subs.forEach((s) => s.dispose()) };
}
