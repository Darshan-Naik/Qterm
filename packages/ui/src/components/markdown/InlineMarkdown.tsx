import { useMemo } from "react";
import { lexInline, lineHtml } from "@/lib/inlineMarkdown";
import { InlineTokens, type InlineParts } from "./InlineTokens";

// Rows are buttons and are cut to fit, so nothing in them opens anything.
const ROW_PARTS: InlineParts = {
  code: (text) => (
    <code className="rounded bg-secondary/80 px-1 py-px font-mono text-[0.92em] text-foreground/85">{text}</code>
  ),
  link: (_href, children) => (
    <span className="text-foreground/85 underline decoration-muted-foreground/45 underline-offset-2">{children}</span>
  ),
  image: (_href, alt) => alt,
  html: lineHtml,
};

/** One line of markdown in a row: formatting only, safe in a button and in truncated text. */
export function InlineMarkdown({ text }: { text: string }) {
  const tokens = useMemo(() => lexInline(text), [text]);
  return <InlineTokens tokens={tokens} parts={ROW_PARTS} />;
}
