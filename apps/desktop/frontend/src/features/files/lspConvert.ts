// Between Monaco (1-based lines and columns, its own enums) and the
// language server protocol (0-based, its own enums).
import * as monaco from "monaco-editor";

type LspPosition = { line: number; character: number };
type LspRange = { start: LspPosition; end: LspPosition };

export type LspLocation = { uri: string; range: LspRange };

export const toLspPosition = (p: monaco.IPosition): LspPosition => ({
  line: p.lineNumber - 1,
  character: p.column - 1,
});

export const toMonacoRange = (r: LspRange): monaco.IRange => ({
  startLineNumber: r.start.line + 1,
  startColumn: r.start.character + 1,
  endLineNumber: r.end.line + 1,
  endColumn: r.end.character + 1,
});

export const fileUriToPath = (uri: string): string =>
  uri.startsWith("file://") ? decodeURIComponent(uri.slice("file://".length)) : uri;

export const pathToFileUri = (abs: string): string => monaco.Uri.file(abs).toString();

/** Location | Location[] | LocationLink[] → a flat list. */
export function normalizeLocations(result: unknown): LspLocation[] {
  if (!result) return [];
  const list = Array.isArray(result) ? result : [result];
  const out: LspLocation[] = [];
  for (const item of list as Array<Record<string, unknown>>) {
    if (!item || typeof item !== "object") continue;
    if (typeof item.targetUri === "string" && item.targetRange) {
      out.push({ uri: item.targetUri, range: (item.targetSelectionRange ?? item.targetRange) as LspRange });
    } else if (typeof item.uri === "string" && item.range) {
      out.push({ uri: item.uri, range: item.range as LspRange });
    }
  }
  return out;
}

type MarkedString = string | { language: string; value: string };

export function toMonacoHover(hover: { contents?: unknown; range?: LspRange } | null): monaco.languages.Hover | null {
  if (!hover?.contents) return null;
  const contents: monaco.IMarkdownString[] = [];
  const push = (value: string) => {
    if (value.trim()) contents.push({ value });
  };
  const part = (c: MarkedString) => (typeof c === "string" ? push(c) : push("```" + c.language + "\n" + c.value + "\n```"));
  const c = hover.contents as MarkedString | MarkedString[] | { kind?: string; value: string };
  if (Array.isArray(c)) c.forEach(part);
  else if (typeof c === "string") push(c);
  else if ("kind" in c) push(c.value);
  else part(c as MarkedString);
  if (contents.length === 0) return null;
  return { contents, range: hover.range ? toMonacoRange(hover.range) : undefined };
}

const COMPLETION_KIND: Record<number, monaco.languages.CompletionItemKind> = {
  1: monaco.languages.CompletionItemKind.Text,
  2: monaco.languages.CompletionItemKind.Method,
  3: monaco.languages.CompletionItemKind.Function,
  4: monaco.languages.CompletionItemKind.Constructor,
  5: monaco.languages.CompletionItemKind.Field,
  6: monaco.languages.CompletionItemKind.Variable,
  7: monaco.languages.CompletionItemKind.Class,
  8: monaco.languages.CompletionItemKind.Interface,
  9: monaco.languages.CompletionItemKind.Module,
  10: monaco.languages.CompletionItemKind.Property,
  11: monaco.languages.CompletionItemKind.Unit,
  12: monaco.languages.CompletionItemKind.Value,
  13: monaco.languages.CompletionItemKind.Enum,
  14: monaco.languages.CompletionItemKind.Keyword,
  15: monaco.languages.CompletionItemKind.Snippet,
  16: monaco.languages.CompletionItemKind.Color,
  17: monaco.languages.CompletionItemKind.File,
  18: monaco.languages.CompletionItemKind.Reference,
  19: monaco.languages.CompletionItemKind.Folder,
  20: monaco.languages.CompletionItemKind.EnumMember,
  21: monaco.languages.CompletionItemKind.Constant,
  22: monaco.languages.CompletionItemKind.Struct,
  23: monaco.languages.CompletionItemKind.Event,
  24: monaco.languages.CompletionItemKind.Operator,
  25: monaco.languages.CompletionItemKind.TypeParameter,
};

type LspCompletionItem = {
  label: string;
  kind?: number;
  detail?: string;
  documentation?: string | { value: string };
  sortText?: string;
  filterText?: string;
  insertText?: string;
  insertTextFormat?: number;
  textEdit?: { range?: LspRange; insert?: LspRange; newText: string };
};

export function toMonacoCompletions(result: unknown, fallback: monaco.IRange): monaco.languages.CompletionItem[] {
  const items = (Array.isArray(result) ? result : ((result as { items?: unknown[] } | null)?.items ?? [])) as LspCompletionItem[];
  return items.map((item) => {
    const edit = item.textEdit;
    const editRange = edit?.range ?? edit?.insert;
    const doc = item.documentation;
    return {
      label: item.label,
      kind: (item.kind ? COMPLETION_KIND[item.kind] : undefined) ?? monaco.languages.CompletionItemKind.Text,
      detail: item.detail,
      documentation: typeof doc === "string" ? doc : doc?.value ? { value: doc.value } : undefined,
      sortText: item.sortText,
      filterText: item.filterText,
      insertText: edit?.newText ?? item.insertText ?? item.label,
      // 2 = snippet syntax ($1, ${2:name}).
      insertTextRules: item.insertTextFormat === 2 ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
      range: editRange ? toMonacoRange(editRange) : fallback,
    };
  });
}

const SEVERITY: Record<number, monaco.MarkerSeverity> = {
  1: monaco.MarkerSeverity.Error,
  2: monaco.MarkerSeverity.Warning,
  3: monaco.MarkerSeverity.Info,
  4: monaco.MarkerSeverity.Hint,
};

export type LspDiagnostic = {
  severity?: number;
  message?: string | { value: string };
  source?: string;
  code?: string | number;
  range?: LspRange;
};

export function toMonacoMarker(d: LspDiagnostic): monaco.editor.IMarkerData | null {
  if (!d.range) return null;
  return {
    severity: (d.severity ? SEVERITY[d.severity] : undefined) ?? monaco.MarkerSeverity.Error,
    message: typeof d.message === "string" ? d.message : (d.message?.value ?? ""),
    source: d.source,
    code: d.code != null ? String(d.code) : undefined,
    ...toMonacoRange(d.range),
  };
}
