// Between Monaco (1-based lines and columns, its own enums) and the
// language server protocol (0-based, its own enums).
import * as monaco from "monaco-editor";
import type { OutlineKind, OutlineNode } from "@/lib/fileOutline";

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
  tags?: number[];
};

export function toMonacoMarker(d: LspDiagnostic): monaco.editor.IMarkerData | null {
  if (!d.range) return null;
  return {
    severity: (d.severity ? SEVERITY[d.severity] : undefined) ?? monaco.MarkerSeverity.Error,
    message: typeof d.message === "string" ? d.message : (d.message?.value ?? ""),
    source: d.source,
    code: d.code != null ? String(d.code) : undefined,
    // Unused code (1) fades and deprecated code (2) is struck through.
    tags: d.tags?.map((tag) => (tag === 1 ? monaco.MarkerTag.Unnecessary : monaco.MarkerTag.Deprecated)),
    ...toMonacoRange(d.range),
  };
}

const SYMBOL_KIND: Record<number, monaco.languages.SymbolKind> = {
  1: monaco.languages.SymbolKind.File,
  2: monaco.languages.SymbolKind.Module,
  3: monaco.languages.SymbolKind.Namespace,
  4: monaco.languages.SymbolKind.Package,
  5: monaco.languages.SymbolKind.Class,
  6: monaco.languages.SymbolKind.Method,
  7: monaco.languages.SymbolKind.Property,
  8: monaco.languages.SymbolKind.Field,
  9: monaco.languages.SymbolKind.Constructor,
  10: monaco.languages.SymbolKind.Enum,
  11: monaco.languages.SymbolKind.Interface,
  12: monaco.languages.SymbolKind.Function,
  13: monaco.languages.SymbolKind.Variable,
  14: monaco.languages.SymbolKind.Constant,
  15: monaco.languages.SymbolKind.String,
  16: monaco.languages.SymbolKind.Number,
  17: monaco.languages.SymbolKind.Boolean,
  18: monaco.languages.SymbolKind.Array,
  19: monaco.languages.SymbolKind.Object,
  20: monaco.languages.SymbolKind.Key,
  21: monaco.languages.SymbolKind.Null,
  22: monaco.languages.SymbolKind.EnumMember,
  23: monaco.languages.SymbolKind.Struct,
  24: monaco.languages.SymbolKind.Event,
  25: monaco.languages.SymbolKind.Operator,
  26: monaco.languages.SymbolKind.TypeParameter,
};

type LspDocumentSymbol = {
  name?: string;
  detail?: string;
  kind?: number;
  range?: LspRange;
  selectionRange?: LspRange;
  children?: LspDocumentSymbol[];
  containerName?: string;
  location?: { range?: LspRange };
};

/** Hierarchical DocumentSymbol[] or flat SymbolInformation[] → Monaco DocumentSymbol[]. */
export function toMonacoDocumentSymbols(result: unknown): monaco.languages.DocumentSymbol[] {
  if (!Array.isArray(result)) return [];
  const out: monaco.languages.DocumentSymbol[] = [];
  for (const raw of result as LspDocumentSymbol[]) {
    if (!raw || typeof raw !== "object" || !raw.name) continue;
    const kind = (raw.kind ? SYMBOL_KIND[raw.kind] : undefined) ?? monaco.languages.SymbolKind.Variable;
    if (raw.range && raw.selectionRange) {
      out.push({
        name: raw.name,
        detail: raw.detail ?? "",
        kind,
        tags: [],
        range: toMonacoRange(raw.range),
        selectionRange: toMonacoRange(raw.selectionRange),
        children: toMonacoDocumentSymbols(raw.children ?? []),
      });
    } else if (raw.location?.range) {
      const range = toMonacoRange(raw.location.range);
      out.push({
        name: raw.name,
        detail: raw.containerName ?? "",
        kind,
        tags: [],
        range,
        selectionRange: range,
        children: [],
      });
    }
  }
  return out;
}

/** The editor's kinds, as few as the trail above a file tells apart. */
function outlineKind(kind: monaco.languages.SymbolKind): OutlineKind {
  const K = monaco.languages.SymbolKind;
  switch (kind) {
    case K.Function:
    case K.Event:
    case K.Operator:
      return "function";
    case K.Method:
    case K.Constructor:
      return "method";
    case K.Class:
    case K.Struct:
    case K.Module:
    case K.Namespace:
      return "class";
    case K.Interface:
      return "interface";
    case K.TypeParameter:
      return "type";
    case K.Enum:
    case K.EnumMember:
      return "enum";
    case K.Property:
    case K.Field:
    case K.Key:
      return "property";
    default:
      return "const";
  }
}

export const toOutline = (symbols: readonly monaco.languages.DocumentSymbol[]): OutlineNode[] =>
  symbols.map((symbol) => ({
    name: symbol.name,
    kind: outlineKind(symbol.kind),
    line: symbol.range.startLineNumber,
    column: symbol.selectionRange.startColumn,
    endLine: symbol.range.endLineNumber,
    children: toOutline(symbol.children ?? []),
  }));
