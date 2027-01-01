// Where a name in the editor lives, and everywhere it is used, for the editor's
// own Go to Definition, Go to References, their peek and the ⌘ click. A
// definition that is only a lazy wrapper is followed to the component it loads,
// and TypeScript and JavaScript still work without a language server.
import * as monaco from "monaco-editor";
import { NavFollowLazy } from "../../../../wailsjs/go/main/App";
import { documents } from "../documents";
import { askServer, isTsJs, LSP_MONACO_LANGUAGES, serverIsLive } from "../lspClient";
import { fileUriToPath, normalizeLocations, toLspPosition, toMonacoRange } from "../lspConvert";
import { openAbsoluteFile } from "../open";
import { importsOf } from "./fileUsages";
import { loadPeekModels } from "./peekModels";
import { resolveOnDisk, type EditorFile } from "./resolveOnDisk";
import { addPlaces, containsPlace, isDefaultExport, isInImport } from "./usages";

type Model = monaco.editor.ITextModel;
type Place = { absPath: string; range: monaco.IRange };

/** More places than this and the list is no use anyway. */
const MAX_PLACES = 2000;

/** The files on screen, by their model. */
const files = new Map<string, EditorFile>();

const placeAt = (at: { absPath: string; line: number; column: number }): Place => ({
  absPath: at.absPath,
  range: { startLineNumber: at.line, startColumn: at.column, endLineNumber: at.line, endColumn: at.column },
});

/** The server's places for a method, leaving out what isn't a file (a class inside a jar). */
const placesOf = (result: unknown): Place[] =>
  normalizeLocations(result)
    .filter((l) => l.uri.startsWith("file://"))
    .slice(0, MAX_PLACES)
    .map((l) => ({ absPath: fileUriToPath(l.uri), range: toMonacoRange(l.range) }));

async function definitionsAt(model: Model, file: EditorFile, at: monaco.Position): Promise<Place[]> {
  const onDisk = async () => {
    const found = await resolveOnDisk(model, file, at);
    return found && placeAt(found);
  };
  // While the server starts (it may be installing), the disk answers at once.
  if (!serverIsLive(model)) {
    const found = await onDisk();
    if (found) return [found];
  }
  const answer = await askServer(model, "textDocument/definition", { position: toLspPosition(at) });
  if (model.isDisposed()) return [];
  const places = answer.ok ? placesOf(answer.result) : [];
  if (places.length > 1) return places;
  const place = places[0];
  if (!place) {
    const found = await onDisk();
    return found ? [found] : [];
  }
  if (place.absPath === file.absPath) {
    // While the server is still reading the project it knows only this file, and
    // stops at the import. The disk knows where that leads.
    if (isTsJs(model) && isInImport(model.getLinesContent(), place.range.startLineNumber - 1)) {
      const found = await onDisk();
      if (found) return [found];
    }
    // On the declaration itself the answer has to stay the declaration: that is
    // what makes the editor show its references instead.
    if (containsPlace(place.range, at)) return places;
  }
  if (file.checkout !== null && isTsJs(model)) {
    const text = place.absPath === file.absPath ? model.getValue() : (documents.unsavedText(place.absPath) ?? null);
    const lazy = await NavFollowLazy(
      file.checkout,
      { path: place.absPath, line: place.range.startLineNumber, column: place.range.startColumn },
      text,
    ).catch(() => null);
    if (lazy) return [placeAt({ absPath: lazy.path, line: lazy.line, column: lazy.column })];
  }
  return places;
}

async function referencesAt(model: Model, file: EditorFile, at: monaco.Position, includeDeclaration: boolean): Promise<Place[]> {
  const name = model.getWordAtPosition(at)?.word ?? "";
  // Servers leave out the import() calls that load a default export's file.
  const loadedByFile =
    file.checkout !== null && isTsJs(model) && isDefaultExport(model.getValue(), model.getLineContent(at.lineNumber), name);
  const [answer, loads] = await Promise.all([
    askServer(model, "textDocument/references", { position: toLspPosition(at), context: { includeDeclaration } }),
    loadedByFile ? importsOf(file.checkout!, file.root, file.path, serverIsLive(model)) : [],
  ]);
  return addPlaces(
    answer.ok ? placesOf(answer.result) : [],
    loads.map(({ absPath, line, column, endColumn }) => {
      const place = placeAt({ absPath, line, column });
      return { ...place, range: { ...place.range, endColumn: endColumn ?? column } };
    }),
  );
}

/** Places as the editor takes them, each with a model to be shown from. */
async function toLocations(places: Place[]): Promise<monaco.languages.Location[]> {
  await loadPeekModels(places.map((p) => p.absPath));
  return places.map(({ absPath, range }) => ({ uri: monaco.Uri.file(absPath), range }));
}

let installed = false;

function install() {
  if (installed) return;
  installed = true;
  for (const language of LSP_MONACO_LANGUAGES) {
    monaco.languages.registerDefinitionProvider(language, {
      provideDefinition: async (model, position) => {
        const file = files.get(model.uri.toString());
        return file ? toLocations(await definitionsAt(model, file, position)) : null;
      },
    });
    monaco.languages.registerReferenceProvider(language, {
      provideReferences: async (model, position, { includeDeclaration }) => {
        const file = files.get(model.uri.toString());
        return file ? toLocations(await referencesAt(model, file, position, includeDeclaration)) : null;
      },
    });
  }
  // Another file opens as a tab, at the place asked for.
  monaco.editor.registerEditorOpener({
    openCodeEditor: (source, resource, at) => {
      if (resource.scheme !== "file" || resource.toString() === source.getModel()?.uri.toString()) return false;
      const place = at && "startLineNumber" in at ? { lineNumber: at.startLineNumber, column: at.startColumn } : at;
      openAbsoluteFile(resource.fsPath, place?.lineNumber, place?.column);
      return true;
    },
  });
}

/** Lets names in an editor be followed, whether or not its file is in a project. */
export function attachNavigation(editor: monaco.editor.IStandaloneCodeEditor, file: EditorFile): monaco.IDisposable {
  const model = editor.getModel();
  if (!model || !LSP_MONACO_LANGUAGES.includes(model.getLanguageId())) return { dispose() {} };
  install();
  const key = model.uri.toString();
  files.set(key, file);
  const usages = editor.addAction({
    id: "qterm.findUsages",
    label: "Find usages",
    keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.F7],
    run: () => editor.trigger("qterm", "editor.action.goToReferences", null),
  });
  return {
    dispose() {
      usages.dispose();
      if (files.get(key) === file) files.delete(key);
    },
  };
}
