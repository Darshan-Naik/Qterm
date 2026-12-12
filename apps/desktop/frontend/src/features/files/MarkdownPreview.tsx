import { useMemo, type ReactNode } from "react";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { cn } from "@/lib/utils";

function safeExternalUrl(raw: string): string | null {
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

/** Lightweight markdown preview without a third-party renderer. */
export function MarkdownPreview({ source, className }: { source: string; className?: string }) {
  const blocks = useMemo(() => renderBlocks(source), [source]);
  return (
    <div className={cn("prose-qterm h-full overflow-auto px-5 py-4 text-[13px] leading-relaxed", className)}>
      {blocks}
    </div>
  );
}

function renderBlocks(source: string): ReactNode[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const out: React.ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      out.push(
        <pre
          key={key++}
          className="my-3 overflow-auto rounded-md bg-secondary/70 p-3 font-mono text-[12px]"
          data-lang={lang || undefined}
        >
          <code>{code.join("\n")}</code>
        </pre>
      );
      continue;
    }
    if (/^#{1,3}\s/.test(line)) {
      const level = line.match(/^#+/)?.[0].length || 1;
      const text = line.replace(/^#{1,3}\s+/, "");
      const Tag = (level === 1 ? "h1" : level === 2 ? "h2" : "h3") as "h1" | "h2" | "h3";
      out.push(
        <Tag
          key={key++}
          className={cn(
            "mb-2 mt-4 font-semibold tracking-tight",
            level === 1 && "text-[18px]",
            level === 2 && "text-[15px]",
            level === 3 && "text-[13px]"
          )}
        >
          {inline(text)}
        </Tag>
      );
      i += 1;
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ""));
        i += 1;
      }
      out.push(
        <ul key={key++} className="my-2 list-disc space-y-1 pl-5 text-foreground/90">
          {items.map((item, idx) => (
            <li key={idx}>{inline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }
    if (line.trim() === "") {
      i += 1;
      continue;
    }
    const para: string[] = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() !== "" && !lines[i].startsWith("#") && !lines[i].startsWith("```") && !/^[-*]\s+/.test(lines[i])) {
      para.push(lines[i]);
      i += 1;
    }
    out.push(
      <p key={key++} className="my-2 text-foreground/90">
        {inline(para.join(" "))}
      </p>
    );
  }
  return out;
}

function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\(([^)]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const token = m[0];
    if (token.startsWith("`")) {
      parts.push(
        <code key={k++} className="rounded bg-secondary/80 px-1 py-px font-mono text-[12px]">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**")) {
      parts.push(<strong key={k++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*")) {
      parts.push(<em key={k++}>{token.slice(1, -1)}</em>);
    } else if (m[2] && m[3]) {
      const safe = safeExternalUrl(m[3]);
      if (safe) {
        parts.push(
          <a
            key={k++}
            href={safe}
            className="text-primary underline underline-offset-2 hover:opacity-80"
            onClick={(e) => {
              e.preventDefault();
              BrowserOpenURL(safe);
            }}
          >
            {m[2]}
          </a>
        );
      } else {
        parts.push(<span key={k++}>{m[2]}</span>);
      }
    }
    last = m.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
