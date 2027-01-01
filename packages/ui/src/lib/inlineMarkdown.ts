import { Lexer, type Token, type Tokens } from "marked";

// Text inside a block of markdown, read by one parser for everything that
// shows it. Rows show one line of what an agent wrote in passing: a job's
// question, a run's summary, a gate.

const RULE_LINE = /^[-*_=\s]{3,}$/;
const TABLE_DIVIDER = /^\|?[\s:|-]*-[\s:|-]*\|[\s:|-]*$/;
const HTML_COMMENT = /^<!--.*-->$/;
const FORMAT_TAG = /^<\/?(?:b|strong|i|em|code|span|a|p|del|s|u|mark|small|sub|sup)(?:\s[^>]*)?>$/i;
const CUT = /(?:…|\.{3})$/;
/** A link whose address was cut off, with what marks the cut. */
const CUT_LINK = /!?\[([^\]\n]+)\]\([^)\n]*?(…|\.{3})$/;
const CODE_SPAN = /(`+)[^`][\s\S]*?\1/g;

/** A line cut short lost the closing marks with the rest: they go back on. */
function mendCut(line: string): string {
  if (!CUT.test(line)) return line;
  let out = line.replace(CUT_LINK, "$1$2");
  for (const mark of ["`", "~~", "__", "**"]) {
    const prose = out.replace(CODE_SPAN, (code) => " ".repeat(code.length));
    const open = prose.split(mark).length % 2 === 0 && /^\S/.test(prose.slice(prose.lastIndexOf(mark) + mark.length));
    if (open) out += mark;
  }
  return out;
}

export function lexInline(line: string): Token[] {
  return Lexer.lexInline(mendCut(line), { gfm: true });
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", hellip: "…", mdash: "—", ndash: "–",
  copy: "©", reg: "®", trade: "™", times: "×", rarr: "→", larr: "←", bull: "•", middot: "·",
};

/** Text as it reads: the markup's own escapes resolved. */
export function decodeEntities(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name] ?? whole;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** What a raw HTML piece shows as: a line break breaks, a comment is nothing, the rest is the text it is. */
export function htmlText(raw: string): string {
  const text = raw.replace(/<!--[\s\S]*?-->/g, "");
  return /^\s*<br\s*\/?>\s*$/i.test(text) ? "\n" : text;
}

/** What a raw HTML piece is in a single line: tags that only format are dropped. */
export function lineHtml(raw: string): string {
  if (FORMAT_TAG.test(raw)) return "";
  const text = htmlText(raw);
  return text === "\n" ? " " : text;
}

function plainText(tokens: readonly Token[]): string {
  return tokens
    .map((token) => {
      if (token.type === "html") return lineHtml(token.raw);
      if (token.type === "br") return " ";
      if (token.type === "codespan") return (token as Tokens.Codespan).text;
      if ("tokens" in token && token.tokens) return plainText(token.tokens);
      return decodeEntities("text" in token ? String(token.text) : token.raw);
    })
    .join("");
}

/** The same line as text, for a tooltip or a label. */
export function stripInlineMarkdown(line: string): string {
  return plainText(lexInline(line)).replace(/\s+/g, " ").trim();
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
