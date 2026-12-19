import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { openWebLink } from "@/features/browser/openLink";
import { useActiveEditorTheme } from "@/features/extensions/themes";
import { isRootDark, subscribeRootAttrs } from "@/lib/rootAttrs";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useChatTimeline } from "./chatTimelineContext";
import { getCachedHighlight, highlightCode, type HighlightLine } from "./codeHighlight";
import {
  isTableStart,
  parseInlineCodeFilePath,
  parseMarkdownFileHref,
  parseTableCells,
  parseTableSeparator,
  type TableAlign,
} from "./markdownHelpers";

function safeUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol === "http:" || u.protocol === "https:" || u.protocol === "mailto:") {
      return u.toString();
    }
  } catch {
    /* ignore */
  }
  return null;
}

function parseSessionHref(raw: string): string | null {
  const m = /^qterm:\/\/session\/([^/?#\s]+)$/i.exec(raw.trim());
  if (!m) return null;
  try {
    const id = decodeURIComponent(m[1]).trim();
    return id || null;
  } catch {
    return m[1].trim() || null;
  }
}

function useIsDark(): boolean {
  const [dark, setDark] = useState(() => isRootDark());
  useEffect(() => subscribeRootAttrs(() => setDark(isRootDark())), []);
  return dark;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const dark = useIsDark();
  const editor = useActiveEditorTheme();
  const [tokens, setTokens] = useState<HighlightLine[] | null>(() =>
    getCachedHighlight(code, lang, dark, editor)
  );

  useEffect(() => {
    const cached = getCachedHighlight(code, lang, dark, editor);
    setTokens(cached);
    if (cached || !lang) return;
    let cancelled = false;
    void highlightCode(code, lang, dark, editor).then((result) => {
      if (!cancelled && result) setTokens(result);
    });
    return () => {
      cancelled = true;
    };
  }, [code, lang, dark, editor]);

  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <div className="my-2 overflow-hidden rounded-md border border-border/60 bg-muted/60">
      <div className="flex items-center justify-between border-b border-border/50 px-3 py-1 text-[11px] text-muted-foreground">
        <span className="font-mono">{lang || "code"}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
        >
          {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="max-h-[28rem] overflow-auto px-3 py-2.5 font-mono text-[12px] leading-relaxed text-foreground/90">
        {tokens ? (
          <code>
            {tokens.map((line, lineIdx) => (
              <span key={lineIdx} className="block">
                {line.length === 0 ? (
                  "\n"
                ) : (
                  line.map((tok, tokIdx) => (
                    <span
                      key={tokIdx}
                      style={{
                        color: tok.color,
                        fontStyle: tok.fontStyle && tok.fontStyle & 1 ? "italic" : undefined,
                        fontWeight: tok.fontStyle && tok.fontStyle & 2 ? 600 : undefined,
                        textDecoration: tok.fontStyle && tok.fontStyle & 4 ? "underline" : undefined,
                      }}
                    >
                      {tok.content}
                    </span>
                  ))
                )}
              </span>
            ))}
          </code>
        ) : (
          <code>{code}</code>
        )}
      </pre>
    </div>
  );
}

/** Lightweight, safe Markdown renderer for chat assistant prose. */
export function ChatMarkdown({ source, className }: { source: string; className?: string }) {
  const { onOpenFile } = useChatTimeline();
  const nodes = useMemo(() => renderMarkdown(source, onOpenFile), [source, onOpenFile]);
  return (
    <div className={cn("space-y-2 text-[13.5px] leading-relaxed text-foreground/95", className)}>
      {nodes}
    </div>
  );
}

function alignClass(align: TableAlign | undefined): string {
  if (align === "center") return "text-center";
  if (align === "right") return "text-right";
  return "text-left";
}

function renderMarkdown(source: string, onOpenFile?: (path: string) => void): ReactNode[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith("```")) {
      const lang = line.slice(3).trim().split(/\s+/)[0] || "";
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].startsWith("```")) i += 1;
      out.push(<CodeBlock key={key++} lang={lang} code={code.join("\n")} />);
      continue;
    }

    if (isTableStart(line, lines[i + 1])) {
      const headers = parseTableCells(line);
      const aligns = parseTableSeparator(lines[i + 1]) || [];
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) {
        rows.push(parseTableCells(lines[i]));
        i += 1;
      }
      out.push(
        <div key={key++} className="my-2 overflow-x-auto rounded-md border border-border/60">
          <table className="w-full border-collapse text-[12.5px]">
            <thead className="border-b border-border/60 bg-muted/40">
              <tr>
                {headers.map((cell, ci) => (
                  <th
                    key={ci}
                    className={cn(
                      "px-3 py-1.5 font-medium text-foreground",
                      alignClass(aligns[ci])
                    )}
                  >
                    {renderInline(cell, onOpenFile)}
                  </th>
                ))}
              </tr>
            </thead>
            {rows.length > 0 ? (
              <tbody className="divide-y divide-border/40">
                {rows.map((row, ri) => (
                  <tr key={ri} className="hover:bg-muted/20">
                    {headers.map((_, ci) => (
                      <td
                        key={ci}
                        className={cn(
                          "px-3 py-1.5 align-top text-foreground/90",
                          alignClass(aligns[ci])
                        )}
                      >
                        {renderInline(row[ci] ?? "", onOpenFile)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ) : null}
          </table>
        </div>
      );
      continue;
    }

    if (/^---+$|^\*\*\*+$/.test(line.trim())) {
      out.push(<hr key={key++} className="my-3 border-border/60" />);
      i += 1;
      continue;
    }

    if (/^#{1,4}\s/.test(line)) {
      const level = line.match(/^#+/)?.[0].length || 1;
      const text = line.replace(/^#{1,4}\s+/, "");
      const Tag = (level === 1 ? "h2" : level === 2 ? "h3" : "h4") as "h2" | "h3" | "h4";
      out.push(
        <Tag
          key={key++}
          className={cn(
            "pt-1.5 font-semibold tracking-tight text-foreground",
            level === 1 && "text-[16px]",
            level === 2 && "text-[14.5px]",
            level >= 3 && "text-[13.5px]"
          )}
        >
          {renderInline(text, onOpenFile)}
        </Tag>
      );
      i += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoted.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      out.push(
        <blockquote
          key={key++}
          className="border-l-2 border-border pl-3 text-muted-foreground"
        >
          {renderInline(quoted.join("\n"), onOpenFile)}
        </blockquote>
      );
      continue;
    }

    if (/^[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*+]\s+/, ""));
        i += 1;
      }
      out.push(
        <ul key={key++} className="list-disc space-y-1 pl-5">
          {items.map((item, idx) => (
            <li key={idx} className="break-words">
              {renderInline(item, onOpenFile)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      out.push(
        <ol key={key++} className="list-decimal space-y-1 pl-5">
          {items.map((item, idx) => (
            <li key={idx} className="break-words">
              {renderInline(item, onOpenFile)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    if (line.trim() === "") {
      i += 1;
      continue;
    }

    const para: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].startsWith("```") &&
      !/^#{1,4}\s/.test(lines[i]) &&
      !/^[-*+]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !isTableStart(lines[i], lines[i + 1])
    ) {
      para.push(lines[i]);
      i += 1;
    }
    out.push(
      <p key={key++} className="whitespace-pre-wrap break-words">
        {renderInline(para.join("\n"), onOpenFile)}
      </p>
    );
  }

  return out;
}

function renderInline(text: string, onOpenFile?: (path: string) => void): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\n]+\*|\[([^\]]+)\]\(([^)]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;

  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const token = m[0];
    if (token.startsWith("`")) {
      const inner = token.slice(1, -1);
      const fileTarget = onOpenFile ? parseInlineCodeFilePath(inner) : null;
      if (fileTarget && onOpenFile) {
        const targetArg = fileTarget.line ? `${fileTarget.path}:${fileTarget.line}` : fileTarget.path;
        parts.push(
          <button
            key={k++}
            type="button"
            title={`Open ${targetArg}`}
            onClick={() => onOpenFile(targetArg)}
            className="inline cursor-pointer rounded bg-muted/80 px-1.5 py-0.5 font-mono text-[12px] text-foreground underline decoration-border underline-offset-2 transition-colors hover:bg-accent hover:text-primary hover:decoration-primary"
          >
            {inner}
          </button>
        );
      } else {
        parts.push(
          <code
            key={k++}
            className="rounded bg-muted/80 px-1.5 py-0.5 font-mono text-[12px] text-foreground"
          >
            {inner}
          </code>
        );
      }
    } else if (token.startsWith("**")) {
      parts.push(
        <strong key={k++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("~~")) {
      parts.push(
        <del key={k++} className="text-muted-foreground">
          {token.slice(2, -2)}
        </del>
      );
    } else if (token.startsWith("*")) {
      parts.push(<em key={k++}>{token.slice(1, -1)}</em>);
    } else if (m[2] && m[3]) {
      const sessionId = parseSessionHref(m[3]);
      if (sessionId) {
        parts.push(
          <button
            key={k++}
            type="button"
            data-session={sessionId}
            title="Open session"
            onClick={() => void focusSession(sessionId)}
            className="inline cursor-pointer text-primary underline underline-offset-2 hover:opacity-80"
          >
            {m[2]}
          </button>
        );
      } else {
        const safe = safeUrl(m[3]);
        if (safe) {
          parts.push(
            <a
              key={k++}
              href={safe}
              className="text-primary underline underline-offset-2 hover:opacity-80"
              onClick={(e) => openWebLink(safe, e)}
            >
              {m[2]}
            </a>
          );
        } else {
          const fileTarget = onOpenFile ? parseMarkdownFileHref(m[3]) : null;
          if (fileTarget && onOpenFile) {
            const targetArg = fileTarget.line ? `${fileTarget.path}:${fileTarget.line}` : fileTarget.path;
            parts.push(
              <button
                key={k++}
                type="button"
                title={`Open ${targetArg}`}
                onClick={() => onOpenFile(targetArg)}
                className="inline cursor-pointer text-primary underline underline-offset-2 hover:opacity-80"
              >
                {m[2]}
              </button>
            );
          } else {
            parts.push(<span key={k++}>{m[2]}</span>);
          }
        }
      }
    }
    last = m.index + token.length;
  }

  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
