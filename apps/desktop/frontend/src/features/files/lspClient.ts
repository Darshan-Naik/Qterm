// The editor's side of the language servers. Keeps each open file in sync
// with its server (didOpen, debounced didChange, didClose on unmount),
// registers Monaco hover, completion, definition and references providers
// that forward to it, and shows its diagnostics as editor markers.
//
// A model's URI is its file's (the editor is given the absolute path), so
// a definition or reference in another file is just another URI: Monaco
// peeks it from a model loaded here, and opening it goes through the
// editor opener below into the app's viewer.
import * as monaco from "monaco-editor";
import { typescript } from "monaco-editor";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  FsReadAbsolute,
  LspEnsure,
  LspLanguageForPath,
  LspNotify,
  LspRequest,
} from "../../../wailsjs/go/main/App";
import {
  fileUriToPath,
  normalizeLocations,
  toLspPosition,
  toMonacoCompletions,
  toMonacoDocumentSymbols,
  toMonacoHover,
  toMonacoMarker,
  toMonacoRange,
  type LspDiagnostic,
} from "./lspConvert";
import { openAbsoluteFile } from "./open";

type Doc = {
  projectId: string;
  languageId: string;
  uri: string;
  model: monaco.editor.ITextModel;
  synced: number;
};

/** Open documents by model URI (which is the file URI the server knows). */
const docs = new Map<string, Doc>();

// Monaco language ids served by a language server here.
const MONACO_LANGUAGES = ["typescript", "javascript", "go", "java"];
const SYNC_DEBOUNCE_MS = 300;

/** Servers are per family: a .tsx and a .js file share one TypeScript server. */
const family = (languageId: string) =>
  languageId.startsWith("typescript") || languageId.startsWith("javascript") ? "typescript" : languageId;

async function syncIfChanged(doc: Doc) {
  if (doc.model.isDisposed()) return;
  const version = doc.model.getVersionId();
  if (version === doc.synced) return;
  doc.synced = version;
  await LspNotify(doc.projectId, doc.languageId, "textDocument/didChange", {
    textDocument: { uri: doc.uri, version },
    contentChanges: [{ text: doc.model.getValue() }],
  });
}

async function request(model: monaco.editor.ITextModel, method: string, params: Record<string, unknown>) {
  const doc = docs.get(model.uri.toString());
  if (!doc) return null;
  await syncIfChanged(doc);
  const res = await LspRequest(doc.projectId, doc.languageId, method, {
    textDocument: { uri: doc.uri },
    ...params,
  });
  return res?.ok ? res.result : null;
}

// Other files a peek shows need a model. Loaded on demand and capped, the
// oldest dropped unless an editor is showing it.
const PEEK_MODELS_MAX = 40;
const peekModels: monaco.Uri[] = [];

async function ensureModel(uriText: string): Promise<monaco.Uri> {
  const uri = monaco.Uri.parse(uriText);
  if (monaco.editor.getModel(uri)) return uri;
  const read = await FsReadAbsolute(fileUriToPath(uriText)).catch(() => null);
  if (!read || read.kind !== "text" || monaco.editor.getModel(uri)) return uri;
  monaco.editor.createModel(read.content || "", undefined, uri);
  peekModels.push(uri);
  while (peekModels.length > PEEK_MODELS_MAX) {
    const old = peekModels.shift()!;
    if (!docs.has(old.toString())) monaco.editor.getModel(old)?.dispose();
  }
  return uri;
}

async function toMonacoLocations(result: unknown): Promise<monaco.languages.Location[]> {
  const locations = normalizeLocations(result).slice(0, 200);
  const files = [...new Set(locations.map((l) => l.uri))].slice(0, 20);
  await Promise.all(files.map((uri) => ensureModel(uri)));
  return locations.map((l) => ({ uri: monaco.Uri.parse(l.uri), range: toMonacoRange(l.range) }));
}

let installed = false;
let builtinTsOff = false;

// Models the TypeScript server has reported on. Monaco's own worker checks
// syntax only and stays the fallback when no server runs; once the server
// reports it covers syntax too, so the worker's markers (owned by the
// language id) would double every syntax error.
const serverDiagnosed = new WeakSet<monaco.editor.ITextModel>();

const isTsJs = (model: monaco.editor.ITextModel) => {
  const lang = model.getLanguageId();
  return lang === "typescript" || lang === "javascript";
};

function dropWorkerMarkers(model: monaco.editor.ITextModel) {
  const owner = model.getLanguageId();
  if (monaco.editor.getModelMarkers({ resource: model.uri, owner }).length === 0) return;
  monaco.editor.setModelMarkers(model, owner, []);
}

function installProviders() {
  if (installed) return;
  installed = true;
  for (const lang of MONACO_LANGUAGES) {
    monaco.languages.registerHoverProvider(lang, {
      provideHover: async (model, position) =>
        toMonacoHover((await request(model, "textDocument/hover", { position: toLspPosition(position) })) as never),
    });
    monaco.languages.registerDefinitionProvider(lang, {
      provideDefinition: async (model, position) =>
        toMonacoLocations(await request(model, "textDocument/definition", { position: toLspPosition(position) })),
    });
    monaco.languages.registerReferenceProvider(lang, {
      provideReferences: async (model, position, context) =>
        toMonacoLocations(
          await request(model, "textDocument/references", {
            position: toLspPosition(position),
            context: { includeDeclaration: context.includeDeclaration },
          }),
        ),
    });
    monaco.languages.registerDocumentSymbolProvider(lang, {
      provideDocumentSymbols: async (model) =>
        toMonacoDocumentSymbols(await request(model, "textDocument/documentSymbol", {})),
    });
    monaco.languages.registerCompletionItemProvider(lang, {
      triggerCharacters: [".", ":", ">", "/", "@", "<", '"', "'"],
      provideCompletionItems: async (model, position) => {
        if (!docs.has(model.uri.toString())) return { suggestions: [] };
        const result = await request(model, "textDocument/completion", { position: toLspPosition(position) });
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        return { suggestions: toMonacoCompletions(result, range) };
      },
    });
  }
  // The worker re-marks a model after every edit; keep it off the ones the
  // server already reports on.
  monaco.editor.onDidChangeMarkers((uris) => {
    for (const uri of uris) {
      const model = monaco.editor.getModel(uri);
      if (model && serverDiagnosed.has(model)) dropWorkerMarkers(model);
    }
  });
  // A definition in another file opens it in the viewer, at the line.
  monaco.editor.registerEditorOpener({
    openCodeEditor(source, resource, selectionOrPosition) {
      if (resource.scheme !== "file") return false;
      if (source.getModel()?.uri.toString() === resource.toString()) return false;
      const sel = selectionOrPosition as { startLineNumber?: number; lineNumber?: number } | undefined;
      openAbsoluteFile(resource.path, sel?.startLineNumber ?? sel?.lineNumber);
      return true;
    },
  });
}

/** Once a TypeScript server answers, Monaco's single-file one would only repeat it. */
function quietBuiltinTypescript() {
  if (builtinTsOff) return;
  builtinTsOff = true;
  const off = {
    hovers: false,
    completionItems: false,
    definitions: false,
    references: false,
    documentSymbols: false,
    documentHighlights: true,
    rename: false,
    signatureHelp: false,
  };
  typescript.typescriptDefaults.setModeConfiguration({ ...typescript.typescriptDefaults.modeConfiguration, ...off });
  typescript.javascriptDefaults.setModeConfiguration({ ...typescript.javascriptDefaults.modeConfiguration, ...off });
}

type ServerStatusEvent = { projectId?: string; languageId?: string; state?: string; detail?: string };

const payloadOf = <T,>(raw: unknown): T => (Array.isArray(raw) ? raw[0] : raw) as T;

/**
 * Connect an editor showing a project file to its language server. Status
 * text ("Installing language server…") and the issue count come back
 * through the callbacks. Dispose on unmount: it closes the document.
 */
export function attachLsp(opts: {
  editor: monaco.editor.IStandaloneCodeEditor;
  projectId: string;
  relPath: string;
  onStatus: (text: string | null) => void;
  onDiagnostics: (count: number) => void;
}): monaco.IDisposable {
  const { editor, projectId } = opts;
  const model = editor.getModel();
  if (!model) return { dispose() {} };
  installProviders();
  const uri = model.uri.toString();
  let disposed = false;
  let languageId = "";
  let timer: number | null = null;
  const offs: Array<() => void> = [];

  offs.push(
    EventsOn("lsp:status", (raw: unknown) => {
      const st = payloadOf<ServerStatusEvent>(raw);
      if (disposed || !languageId || st?.projectId !== projectId || family(st.languageId || "") !== family(languageId)) return;
      if (st.state === "installing") opts.onStatus("Installing language server…");
      else if (st.state === "error") opts.onStatus("Language server failed");
      else opts.onStatus(null);
    }),
  );

  offs.push(
    EventsOn("lsp:diagnostics", (raw: unknown) => {
      const ev = payloadOf<{ projectId?: string; uri?: string; diagnostics?: LspDiagnostic[] }>(raw);
      if (disposed || ev?.projectId !== projectId || !ev.uri || fileUriToPath(ev.uri) !== model.uri.path) return;
      if (model.isDisposed()) return;
      if (isTsJs(model)) {
        serverDiagnosed.add(model);
        dropWorkerMarkers(model);
      }
      const markers = (ev.diagnostics || []).map(toMonacoMarker).filter((m): m is monaco.editor.IMarkerData => !!m);
      monaco.editor.setModelMarkers(model, "lsp", markers);
      opts.onDiagnostics(markers.length);
    }),
  );

  void (async () => {
    languageId = (await LspLanguageForPath(opts.relPath).catch(() => "")) || "";
    if (disposed || !languageId) return;
    const status = await LspEnsure(projectId, languageId).catch(() => null);
    if (disposed) return;
    if (!status || status.state !== "ready") {
      opts.onStatus(status?.state === "error" ? "Language server failed" : null);
      return;
    }
    opts.onStatus(null);
    if (family(languageId) === "typescript") quietBuiltinTypescript();
    const doc: Doc = { projectId, languageId, uri, model, synced: model.getVersionId() };
    docs.set(uri, doc);
    await LspNotify(projectId, languageId, "textDocument/didOpen", {
      textDocument: { uri, languageId, version: doc.synced, text: model.getValue() },
    });
  })();

  const change = model.onDidChangeContent(() => {
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      const doc = docs.get(uri);
      if (doc) void syncIfChanged(doc);
    }, SYNC_DEBOUNCE_MS);
  });

  // Cmd/Ctrl+hover underline backed by textDocument/definition: only tokens
  // with a resolved definition are underlined, matching Cmd-click navigation.
  let linkDeco: string[] = [];
  let hoverSeq = 0;
  let hoverKey = "";
  const clearUnderline = () => {
    if (linkDeco.length > 0 && !model.isDisposed()) {
      linkDeco = editor.deltaDecorations(linkDeco, []);
    }
    hoverKey = "";
  };

  const moveDisp = editor.onMouseMove(async (e) => {
    if (!(e.event.metaKey || e.event.ctrlKey)) {
      clearUnderline();
      return;
    }
    const position = e.target.position;
    if (!position || disposed || model.isDisposed()) {
      clearUnderline();
      return;
    }
    if (!docs.has(uri)) {
      clearUnderline();
      return;
    }
    const word = model.getWordAtPosition(position);
    const key = `${position.lineNumber}:${word ? word.startColumn : position.column}`;
    if (key === hoverKey) return;
    hoverKey = key;
    const seq = ++hoverSeq;
    const res = await request(model, "textDocument/definition", { position: toLspPosition(position) }).catch(
      () => null,
    );
    if (disposed || seq !== hoverSeq || model.isDisposed()) return;
    const locations = normalizeLocations(res);
    if (locations.length === 0) {
      clearUnderline();
      return;
    }
    const first = (Array.isArray(res) ? res[0] : res) as {
      originSelectionRange?: { start: { line: number; character: number }; end: { line: number; character: number } };
    } | null;
    const range = first?.originSelectionRange
      ? toMonacoRange(first.originSelectionRange)
      : word
        ? {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          }
        : null;
    if (!range) {
      clearUnderline();
      return;
    }
    linkDeco = editor.deltaDecorations(linkDeco, [
      {
        range,
        options: {
          inlineClassName: "qterm-link-underline",
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      },
    ]);
  });
  const leaveDisp = editor.onMouseLeave(() => clearUnderline());
  const blurDisp = editor.onDidBlurEditorWidget(() => clearUnderline());
  const keyUpDisp = editor.onKeyUp((e) => {
    if (e.keyCode === monaco.KeyCode.Meta || e.keyCode === monaco.KeyCode.Ctrl) {
      clearUnderline();
    }
  });

  const closeDoc = () => {
    const doc = docs.get(uri);
    if (!doc) return;
    docs.delete(uri);
    void LspNotify(doc.projectId, doc.languageId, "textDocument/didClose", { textDocument: { uri } });
  };
  const modelDisp = editor.onDidChangeModel(() => {
    clearUnderline();
    closeDoc();
  });

  return {
    dispose() {
      disposed = true;
      if (timer) window.clearTimeout(timer);
      change.dispose();
      moveDisp.dispose();
      leaveDisp.dispose();
      blurDisp.dispose();
      keyUpDisp.dispose();
      modelDisp.dispose();
      clearUnderline();
      for (const off of offs) off();
      if (!model.isDisposed()) monaco.editor.setModelMarkers(model, "lsp", []);
      closeDoc();
    },
  };
}
