import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  LspEnsure,
  LspLanguageForPath,
  LspNotify,
  LspRequest,
} from "../../../wailsjs/go/main/App";

function fileUri(projectPath: string, relPath: string): string {
  const joined = `${projectPath.replace(/\/+$/, "")}/${relPath.replace(/^\/+/, "")}`;
  return `file://${joined}`;
}

export type LspDiagnostic = {
  severity?: number;
  message?: string;
  range?: {
    start?: { line?: number; character?: number };
    end?: { line?: number; character?: number };
  };
};

export async function ensureLanguage(projectId: string, path: string) {
  const languageId = await LspLanguageForPath(path);
  if (!languageId) return null;
  const status = await LspEnsure(projectId, languageId);
  return { languageId, status };
}

export async function didOpen(opts: {
  projectId: string;
  projectPath: string;
  path: string;
  languageId: string;
  text: string;
}) {
  await LspNotify(opts.projectId, opts.languageId, "textDocument/didOpen", {
    textDocument: {
      uri: fileUri(opts.projectPath, opts.path),
      languageId: opts.languageId,
      version: 1,
      text: opts.text,
    },
  });
}

export async function didChange(opts: {
  projectId: string;
  projectPath: string;
  path: string;
  languageId: string;
  text: string;
  version: number;
}) {
  await LspNotify(opts.projectId, opts.languageId, "textDocument/didChange", {
    textDocument: {
      uri: fileUri(opts.projectPath, opts.path),
      version: opts.version,
    },
    contentChanges: [{ text: opts.text }],
  });
}

export function onDiagnostics(
  projectId: string,
  path: string,
  projectPath: string,
  cb: (diags: LspDiagnostic[]) => void
) {
  const want = fileUri(projectPath, path);
  return EventsOn("lsp:diagnostics", (payload: unknown) => {
    const ev = (payload || {}) as {
      projectId?: string;
      uri?: string;
      diagnostics?: LspDiagnostic[];
    };
    if (ev.projectId !== projectId) return;
    if (ev.uri !== want) return;
    cb(Array.isArray(ev.diagnostics) ? ev.diagnostics : []);
  });
}

export async function gotoDefinition(opts: {
  projectId: string;
  projectPath: string;
  path: string;
  languageId: string;
  line: number;
  character: number;
}): Promise<{ path: string; line: number; character: number } | null> {
  const res = await LspRequest(opts.projectId, opts.languageId, "textDocument/definition", {
    textDocument: { uri: fileUri(opts.projectPath, opts.path) },
    position: { line: Math.max(0, opts.line - 1), character: Math.max(0, opts.character) },
  });
  if (res?.error || res?.result == null) return null;
  const loc = Array.isArray(res.result) ? res.result[0] : res.result;
  if (!loc || typeof loc !== "object") return null;
  const uri = String((loc as { uri?: string }).uri || "");
  const range = (loc as { range?: { start?: { line?: number; character?: number } } }).range;
  if (!uri.startsWith("file://") || !range?.start) return null;
  const abs = decodeURIComponent(uri.slice("file://".length));
  const root = opts.projectPath.replace(/\/+$/, "");
  const rel = abs.startsWith(root + "/") ? abs.slice(root.length + 1) : abs;
  return {
    path: rel,
    line: (range.start.line || 0) + 1,
    character: range.start.character || 0,
  };
}
