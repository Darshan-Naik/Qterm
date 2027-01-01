import type { HighlightLine } from "./codeHighlight";

/** The coloured text of one line of code. */
export function HighlightedLine({ line }: { line: HighlightLine }) {
  if (line.length === 0) return "\n";
  return line.map((tok, i) => (
    <span
      key={i}
      style={{
        color: tok.color,
        fontStyle: tok.fontStyle && tok.fontStyle & 1 ? "italic" : undefined,
        fontWeight: tok.fontStyle && tok.fontStyle & 2 ? 600 : undefined,
        textDecoration: tok.fontStyle && tok.fontStyle & 4 ? "underline" : undefined,
      }}
    >
      {tok.content}
    </span>
  ));
}
