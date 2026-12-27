// The editor's side of the language servers. Keeps each open file in sync
// with its server (didOpen, debounced didChange, didClose on unmount),
// registers the Monaco providers that forward to it, and shows its
// diagnostics as editor markers. Definitions and usages are asked for from
// navigation/, which has an answer without a server too.
//
// A model's URI is its file's: the editor is given the absolute path.
import * as monaco from "monaco-editor";
import { typescript } from "monaco-editor";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { LspEnsure, LspLanguageForPath, LspNotify, LspRequest } from "../../../wailsjs/go/main/App";
import {
  fileUriToPath,
  toLspPosition,
  toMonacoCompletions,
  toMonacoDocumentSymbols,
  toMonacoHover,
  toMonacoMarker,
  type LspDiagnostic,
} from "./lspConvert";

type Doc = {
  /** Whose server it is with (lib/checkout). */
  checkout: string;
  languageId: string;
  uri: string;
  model: monaco.editor.ITextModel;
  /** Settles once the server has the file: false when none is running. Null until it is asked. */
  opened: Promise<boolean> | null;
  /** The server has the file open now, so it can answer without a wait. */
  live: boolean;
  /** The model version the server has. */
  synced: number;
  onDiagnostics: (count: number) => void;
};

/** Files on screen by model URI (which is the file URI the server knows). */
const docs = new Map<string, Doc>();

// Monaco language ids served by a language server here.
const MONACO_LANGUAGES = ["typescript", "javascript", "go", "java"];
const SYNC_DEBOUNCE_MS = 300;

/** Servers are per family: a .tsx and a .js file share one TypeScript server. */
const family = (languageId: string) =>
  languageId.startsWith("typescript") || languageId.startsWith("javascript") ? "typescript" : languageId;

/** Gives the server the file unless it has it, starting the server when it isn't running. */
function openDoc(doc: Doc): Promise<boolean> {
  if (doc.opened) return doc.opened;
  const version = doc.model.getVersionId();
  const attempt = LspNotify(doc.checkout, doc.languageId, "textDocument/didOpen", {
    textDocument: { uri: doc.uri, languageId: doc.languageId, version, text: doc.model.getValue() },
  })
    .catch(() => false)
    .then((took) => {
      if (doc.opened !== attempt) return false;
      if (took) {
        doc.live = true;
        if (family(doc.languageId) === "typescript") quietBuiltinTypescript();
      } else {
        doc.opened = null;
      }
      return took;
    });
  doc.synced = version;
  doc.opened = attempt;
  return attempt;
}

/** Brings the server up to date with the editor. False when there is no server. */
async function syncDoc(doc: Doc): Promise<boolean> {
  if (doc.model.isDisposed() || !(await openDoc(doc)) || doc.model.isDisposed()) return false;
  const version = doc.model.getVersionId();
  if (version === doc.synced) return true;
  doc.synced = version;
  return LspNotify(doc.checkout, doc.languageId, "textDocument/didChange", {
    textDocument: { uri: doc.uri, version },
    contentChanges: [{ text: doc.model.getValue() }],
  }).catch(() => false);
}

export type LspAnswer = { ok: true; result: unknown } | { ok: false; error: string };

/** Asks the file's language server; the answer says when there is none. */
export async function askServer(
  model: monaco.editor.ITextModel,
  method: string,
  params: Record<string, unknown>,
): Promise<LspAnswer> {
  const doc = docs.get(model.uri.toString());
  if (!doc) return { ok: false, error: "" };
  await syncDoc(doc);
  // Asked even when the file wasn't taken: the refusal says why.
  const res = await LspRequest(doc.checkout, doc.languageId, method, {
    textDocument: { uri: doc.uri },
    ...params,
  }).catch((e) => ({ ok: false, error: String(e), result: undefined }));
  return res?.ok ? { ok: true, result: res.result } : { ok: false, error: res?.error || "" };
}

/** Whether the file's server can answer now, rather than after it has started. */
export const serverIsLive = (model: monaco.editor.ITextModel): boolean =>
  docs.get(model.uri.toString())?.live ?? false;

async function request(model: monaco.editor.ITextModel, method: string, params: Record<string, unknown>) {
  if (!docs.has(model.uri.toString())) return null;
  const answer = await askServer(model, method, params);
  return answer.ok ? answer.result : null;
}

let installed = false;
let builtinTsOff = false;

// Models the TypeScript server has reported on. Monaco's own worker checks
// syntax only and stays the fallback when no server runs; once the server
// reports it covers syntax too, so the worker's markers (owned by the
// language id) would double every syntax error.
const serverDiagnosed = new WeakSet<monaco.editor.ITextModel>();

export const isTsJs = (model: monaco.editor.ITextModel) => {
  const lang = model.getLanguageId();
  return lang === "typescript" || lang === "javascript";
};

function dropWorkerMarkers(model: monaco.editor.ITextModel) {
  const owner = model.getLanguageId();
  if (monaco.editor.getModelMarkers({ resource: model.uri, owner }).length === 0) return;
  monaco.editor.setModelMarkers(model, owner, []);
}

// projectId is the checkout's id: servers are per checkout.
type ServerStatusEvent = { projectId?: string; languageId?: string; state?: string; detail?: string };
type DiagnosticsEvent = { projectId?: string; uri?: string; diagnostics?: LspDiagnostic[] };

const payloadOf = <T,>(raw: unknown): T => (Array.isArray(raw) ? raw[0] : raw) as T;

const clearServerMarkers = (doc: Doc) => {
  if (doc.model.isDisposed()) return;
  serverDiagnosed.delete(doc.model);
  monaco.editor.setModelMarkers(doc.model, "lsp", []);
  doc.onDiagnostics(0);
};

/** A server that went away took its files with it; the one that replaces it is given them again. */
function onServerStatus(st: ServerStatusEvent) {
  for (const doc of docs.values()) {
    if (doc.checkout !== st.projectId || family(doc.languageId) !== family(st.languageId || "")) continue;
    if (st.state === "ready") void syncDoc(doc);
    else if (doc.live) {
      doc.live = false;
      doc.opened = null;
      clearServerMarkers(doc);
    }
  }
}

function onServerDiagnostics(ev: DiagnosticsEvent) {
  const path = fileUriToPath(ev.uri || "");
  for (const doc of docs.values()) {
    if (doc.checkout !== ev.projectId || doc.model.uri.path !== path || doc.model.isDisposed()) continue;
    if (isTsJs(doc.model)) {
      serverDiagnosed.add(doc.model);
      dropWorkerMarkers(doc.model);
    }
    const markers = (ev.diagnostics || []).map(toMonacoMarker).filter((m): m is monaco.editor.IMarkerData => !!m);
    monaco.editor.setModelMarkers(doc.model, "lsp", markers);
    doc.onDiagnostics(markers.length);
  }
}

function installProviders() {
  if (installed) return;
  installed = true;
  for (const lang of MONACO_LANGUAGES) {
    monaco.languages.registerHoverProvider(lang, {
      provideHover: async (model, position) =>
        toMonacoHover((await request(model, "textDocument/hover", { position: toLspPosition(position) })) as never),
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
  EventsOn("lsp:status", (raw: unknown) => onServerStatus(payloadOf(raw)));
  EventsOn("lsp:diagnostics", (raw: unknown) => onServerDiagnostics(payloadOf(raw)));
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

/** What to say about a file's language server, when there is something to say. */
export type LspNotice = { text: string; detail?: string; busy?: boolean };

function noticeFor(st: ServerStatusEvent | null): LspNotice | null {
  switch (st?.state) {
    case "installing":
      return { text: "Installing language server…", detail: st.detail, busy: true };
    case "unavailable":
      return { text: "No language server", detail: st.detail };
    case "error":
      return { text: "Language server failed", detail: st.detail };
    default:
      return null;
  }
}

/**
 * Connect an editor showing a project file to its language server. What the
 * server is up to and the issue count come back through the callbacks.
 * Dispose on unmount: it closes the document.
 */
export function attachLsp(opts: {
  editor: monaco.editor.IStandaloneCodeEditor;
  checkout: string;
  relPath: string;
  onNotice: (notice: LspNotice | null) => void;
  onDiagnostics: (count: number) => void;
}): monaco.IDisposable {
  const { editor, checkout } = opts;
  const model = editor.getModel();
  if (!model) return { dispose() {} };
  installProviders();
  const uri = model.uri.toString();
  let doc: Doc | null = null;
  let disposed = false;
  let timer: number | null = null;

  const offStatus = EventsOn("lsp:status", (raw: unknown) => {
    const st = payloadOf<ServerStatusEvent>(raw);
    if (!doc || st?.projectId !== checkout || family(st.languageId || "") !== family(doc.languageId)) return;
    opts.onNotice(noticeFor(st));
  });

  void (async () => {
    const languageId = (await LspLanguageForPath(opts.relPath).catch(() => "")) || "";
    if (disposed || !languageId || model.isDisposed()) return;
    doc = { checkout, languageId, uri, model, opened: null, live: false, synced: 0, onDiagnostics: opts.onDiagnostics };
    docs.set(uri, doc);
    const status = await LspEnsure(checkout, languageId).catch(() => null);
    if (disposed) return;
    opts.onNotice(noticeFor(status));
    if (status?.state === "ready") void syncDoc(doc);
  })();

  const change = model.onDidChangeContent(() => {
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      if (doc) void syncDoc(doc);
    }, SYNC_DEBOUNCE_MS);
  });

  const close = () => {
    disposed = true;
    if (timer) window.clearTimeout(timer);
    timer = null;
    const closing = doc;
    doc = null;
    if (!closing) return;
    if (docs.get(uri) === closing) docs.delete(uri);
    clearServerMarkers(closing);
    // After the open it undoes, should that still be on its way.
    void closing.opened?.then((open) => {
      if (open && !docs.has(uri)) {
        void LspNotify(checkout, closing.languageId, "textDocument/didClose", { textDocument: { uri } });
      }
    });
  };
  const modelChange = editor.onDidChangeModel(close);

  return {
    dispose() {
      change.dispose();
      modelChange.dispose();
      offStatus();
      close();
    },
  };
}
