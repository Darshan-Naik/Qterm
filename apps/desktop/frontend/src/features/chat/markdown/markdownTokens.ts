import { Lexer, type Token, type Tokens } from "marked";
import { embedOf, type ChatEmbed } from "../embeds.ts";

/** A reply's markdown as blocks to draw. Nothing here is turned into HTML: it is drawn as elements. */
export function lexMarkdown(source: string): Token[] {
  return new Lexer({ gfm: true, breaks: true })
    .lex(source)
    .filter((token) => token.type !== "space" && token.type !== "def");
}

/** Whether a fenced block has been written to its end; one still streaming hasn't. */
export function isClosedFence(token: Tokens.Code): boolean {
  // An indented block has no fence to close.
  if (token.codeBlockStyle === "indented") return true;
  const lines = token.raw.trimEnd().split("\n");
  const open = /^ {0,3}(`{3,}|~{3,})/.exec(lines[0])?.[1];
  if (!open || lines.length < 2) return false;
  const last = lines[lines.length - 1].trim();
  return last.length >= open.length && last === open[0].repeat(last.length);
}

const SHELL_LANGS = new Set(["sh", "bash", "zsh", "shell", "console", "terminal", "powershell", "pwsh"]);

export type FenceKind = "extension" | "shell" | "mermaid" | "chart" | "code";

/** The language a fence is tagged with, lowercase: "TSX title=x" is "tsx". */
export const fenceLanguage = (token: Tokens.Code): string =>
  (token.lang ?? "").trim().split(/\s+/)[0].toLowerCase();

/**
 * What draws a fenced block. An installed extension that claims the language
 * wins over the built-in cards; a block still being written stays code.
 */
export function fenceKind(token: Tokens.Code, extensionLanguages: ReadonlySet<string>): FenceKind {
  const lang = fenceLanguage(token);
  if (!lang || !isClosedFence(token)) return "code";
  if (extensionLanguages.has(lang)) return "extension";
  if (SHELL_LANGS.has(lang)) return "shell";
  if (lang === "mermaid") return "mermaid";
  if (lang === "chart" || lang === "chartjs") return "chart";
  return "code";
}

export type EmbeddedFile = { embed: ChatEmbed; alt: string };

/** The files a paragraph embeds when it holds nothing else, so they get a row of their own; else null. */
export function mediaRow(token: Token): EmbeddedFile[] | null {
  if (token.type !== "paragraph") return null;
  const inline = (token as Tokens.Paragraph).tokens;
  const items: EmbeddedFile[] = [];
  for (const part of inline) {
    if (part.type === "image") {
      const embed = embedOf((part as Tokens.Image).href);
      if (embed.kind === "link") return null;
      items.push({ embed, alt: (part as Tokens.Image).text });
    } else if (part.type !== "br" && part.raw.trim()) {
      return null;
    }
  }
  return items.length > 0 ? items : null;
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
