/**
 * One line of the markdown agents write, for rows that show it in passing: a
 * job's question, a run's summary, a gate. Bold, italics, code and link labels;
 * never a link itself, since the rows are buttons.
 */
export type InlineToken =
  | { kind: "text" | "code"; text: string }
  | { kind: "strong" | "em" | "del" | "link"; children: InlineToken[] };

const RULE_LINE = /^[-*_=\s]{3,}$/;
const TABLE_DIVIDER = /^\|?[\s:|-]*-[\s:|-]*\|[\s:|-]*$/;
const HTML_COMMENT = /^<!--.*-->$/;
const FORMAT_TAG = /^<\/?(?:b|strong|i|em|code|span|a|p|del|s|u|mark|small|sub|sup)(?:\s[^>]*)?>/i;
const BREAK_TAG = /^<br\s*\/?>/i;
const LINK = /^!?\[([^\]\n]*)\]\([^)\n]*\)/;
/** A link whose address was cut off, with what marks the cut. */
const CUT_LINK = /^!?\[([^\]\n]+)\]\([^)\n]*?(…|\.{3})?$/;
const ESCAPED = /^\\([\\`*_{}[\]()#+\-.!~|>])/;
const WORD = /[\p{L}\p{N}]/u;

/** What each mark means, innermost first. Longest marks first, so `***` isn't read as `**` and a star. */
const MARKS: { mark: string; kinds: ("strong" | "em" | "del")[] }[] = [
  { mark: "***", kinds: ["em", "strong"] },
  { mark: "**", kinds: ["strong"] },
  { mark: "__", kinds: ["strong"] },
  { mark: "~~", kinds: ["del"] },
  { mark: "*", kinds: ["em"] },
  { mark: "_", kinds: ["em"] },
];

/** Where the emphasis opened at `start` closes, or -1. Code in between is passed over. */
function closingMark(text: string, start: number, mark: string): number {
  const inside = start + mark.length;
  if (!text[inside] || /\s/.test(text[inside])) return -1;
  // user_id is a name: underscores count at word edges only.
  if (mark[0] === "_" && start > 0 && WORD.test(text[start - 1])) return -1;
  for (let i = inside; i < text.length; i += 1) {
    if (text[i] === "\\") {
      i += 1;
      continue;
    }
    if (text[i] === "`") {
      const end = text.indexOf("`", i + 1);
      if (end < 0) return -1;
      i = end;
      continue;
    }
    if (!text.startsWith(mark, i) || i === inside || /\s/.test(text[i - 1])) continue;
    const after = text[i + mark.length];
    if (mark[0] === "_" && after && WORD.test(after)) continue;
    // `*a **b***`: a lone star next to another belongs to the longer mark.
    if (mark.length === 1 && after === mark) {
      i += 1;
      continue;
    }
    return i;
  }
  return -1;
}

export function parseInlineMarkdown(source: string): InlineToken[] {
  const out: InlineToken[] = [];
  let plain = "";
  const flush = () => {
    if (plain) out.push({ kind: "text", text: plain });
    plain = "";
  };
  const cut = /(…|\.{3})$/.exec(source)?.[0] ?? "";
  let i = 0;

  scan: while (i < source.length) {
    const rest = source.slice(i);
    const escaped = ESCAPED.exec(rest);
    if (escaped) {
      plain += escaped[1];
      i += 2;
      continue;
    }
    if (rest[0] === "`") {
      const ticks = /^`+/.exec(rest)![0];
      const end = rest.indexOf(ticks, ticks.length);
      if (end > 0) {
        flush();
        out.push({ kind: "code", text: rest.slice(ticks.length, end).replace(/^ (.*\S.*) $/, "$1") });
        i += end + ticks.length;
        continue;
      }
    }
    if (rest[0] === "[" || rest.startsWith("![")) {
      const link = LINK.exec(rest) ?? CUT_LINK.exec(rest);
      if (link) {
        flush();
        if (link[1]) out.push({ kind: "link", children: parseInlineMarkdown(link[1]) });
        plain = link[2] ?? "";
        i += link[0].length;
        continue;
      }
    }
    if (rest[0] === "<") {
      const address = /^<(https?:\/\/[^>\s]+)>/.exec(rest);
      const tag = address ?? BREAK_TAG.exec(rest) ?? FORMAT_TAG.exec(rest);
      if (tag) {
        if (address) plain += address[1];
        else if (BREAK_TAG.test(rest)) plain += " ";
        i += tag[0].length;
        continue;
      }
    }
    for (const { mark, kinds } of MARKS) {
      if (!rest.startsWith(mark)) continue;
      let end = closingMark(source, i, mark);
      // A line cut short lost its closing mark with the rest.
      const open = end < 0 && cut !== "" && mark.length > 1 && !/\s/.test(rest[mark.length] ?? " ");
      if (open) end = source.length;
      if (end < 0) continue;
      flush();
      let inner = parseInlineMarkdown(source.slice(i + mark.length, end));
      for (const kind of kinds) inner = [{ kind, children: inner }];
      out.push(...inner);
      i = open ? end : end + mark.length;
      continue scan;
    }
    plain += rest[0];
    i += 1;
  }
  flush();
  return out;
}

function plainText(tokens: InlineToken[]): string {
  return tokens.map((t) => ("text" in t ? t.text : plainText(t.children))).join("");
}

/** The same line as text, for a tooltip or a label. */
export function stripInlineMarkdown(line: string): string {
  return plainText(parseInlineMarkdown(line)).replace(/\s+/g, " ").trim();
}

/** The first line that says something, without its block marks. Its inline formatting stays. */
export function firstMarkdownLine(text: string | null | undefined): string {
  const lines = (text ?? "").split(/\r?\n/);
  let start = 0;
  if (lines[0]?.trim() === "---") {
    const end = lines.slice(1, 32).findIndex((l) => /^(---|\.\.\.)$/.test(l.trim()));
    if (end >= 0) start = end + 2;
  }
  for (const raw of lines.slice(start)) {
    const line = raw.trim();
    if (!line || /^(```|~~~)/.test(line)) continue;
    if (RULE_LINE.test(line) || TABLE_DIVIDER.test(line) || HTML_COMMENT.test(line)) continue;
    const bare = bareLine(line);
    if (stripInlineMarkdown(bare)) return bare;
  }
  return "";
}

function bareLine(line: string): string {
  let out = line.replace(/^(?:>\s*)+/, "");
  if (/^#{1,6}\s/.test(out)) out = out.replace(/^#+\s+/, "").replace(/\s+#+$/, "");
  out = out.replace(/^[-*+]\s+(?:\[[ xX]\]\s+)?/, "");
  if (out.length > 2 && out.startsWith("|") && out.endsWith("|")) {
    out = out
      .slice(1, -1)
      .split("|")
      .map((cell) => cell.trim())
      .filter(Boolean)
      .join(" · ");
  }
  return out.replace(/\s+/g, " ").trim();
}

/** The first line as text, at most `max` characters. */
export function markdownPreview(text: string | null | undefined, max = Infinity): string {
  const plain = stripInlineMarkdown(firstMarkdownLine(text));
  return plain.length > max ? `${plain.slice(0, Math.max(1, max - 1)).trimEnd()}…` : plain;
}
