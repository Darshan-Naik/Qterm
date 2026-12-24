import { useMemo, type ReactNode } from "react"
import { parseInlineMarkdown, type InlineToken } from "@/lib/inlineMarkdown"

function render(tokens: InlineToken[]): ReactNode {
  return tokens.map((token, index) => {
    switch (token.kind) {
      case "text":
        return token.text
      case "code":
        return (
          <code key={index} className="rounded bg-secondary/80 px-1 py-px font-mono text-[0.92em] text-foreground/85">
            {token.text}
          </code>
        )
      case "strong":
        return (
          <strong key={index} className="font-semibold text-foreground/90">
            {render(token.children)}
          </strong>
        )
      case "em":
        return <em key={index}>{render(token.children)}</em>
      case "del":
        return (
          <del key={index} className="opacity-75">
            {render(token.children)}
          </del>
        )
      case "link":
        return (
          <span
            key={index}
            className="text-foreground/85 underline decoration-muted-foreground/45 underline-offset-2"
          >
            {render(token.children)}
          </span>
        )
    }
  })
}

/** A line of markdown in a row: inline elements only, safe in a button and in truncated text. */
export function InlineMarkdown({ text }: { text: string }) {
  const tokens = useMemo(() => parseInlineMarkdown(text), [text])
  return <>{render(tokens)}</>
}
