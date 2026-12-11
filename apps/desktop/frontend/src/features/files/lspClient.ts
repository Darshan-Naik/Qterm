import {
  LspEnsure,
  LspLanguageForPath,
  LspNotify,
  LspRequest,
} from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

export type LspDiagnosticsPayload = {
  projectId: string;
  languageId: string;
  uri: string;
  diagnostics: unknown[];
};

function fileUri(projectPath: string, relPath: string): string {
  const joined = `${projectPath.replace(/\/+$/, "")}/${relPath.replace(/^\/+/, "")}`;
  return `file://${joined}`;
}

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

export async function gotoDefinition(opts: {
  projectId: string;
  projectPath: string;
  path: string;
  languageId: string;
  line: number;
  character: number;
}) {
  return LspRequest(opts.projectId, opts.languageId, "textDocument/definition", {
    textDocument: { uri: fileUri(opts.projectPath, opts.path) },
    position: { line: opts.line, character: opts.character },
  });
}

export async function hover(opts: {
  projectId: string;
  projectPath: string;
  path: string;
  languageId: string;
  line: number;
  character: number;
}) {
  return LspRequest(opts.projectId, opts.languageId, "textDocument/hover", {
    textDocument: { uri: fileUri(opts.projectPath, opts.path) },
    position: { line: opts.line, character: opts.character },
  });
}

export function onDiagnostics(handler: (payload: LspDiagnosticsPayload) => void): () => void {
  return (EventsOn as (event: string, cb: (...data: unknown[]) => void) => () => void)(
    "lsp:diagnostics",
    (...data: unknown[]) => {
      const raw = data[0];
      if (!raw || typeof raw !== "object") return;
      handler(raw as LspDiagnosticsPayload);
    }
  );
}
