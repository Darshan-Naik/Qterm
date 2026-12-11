import {
  LspEnsure,
  LspLanguageForPath,
  LspNotify,
} from "../../../wailsjs/go/main/App";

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
