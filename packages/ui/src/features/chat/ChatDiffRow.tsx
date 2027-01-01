import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { DiffLine } from "@/features/diff";
import { ROW_SIGN, ROW_TONE, SIGN_TONE } from "@/features/diff/rowLook";
import type { TextRange } from "@/features/diff/wordDiff";

function withWords(text: string, ranges: readonly TextRange[] | undefined, className: string): ReactNode {
  if (!text) return " ";
  if (!ranges?.length) return text;
  const out: ReactNode[] = [];
  let at = 0;
  for (let i = 0; i < ranges.length; i++) {
    const [start, end] = ranges[i];
    if (start > at) out.push(<Fragment key={`t${i}`}>{text.slice(at, start)}</Fragment>);
    out.push(
      <mark key={`m${i}`} className={className}>
        {text.slice(start, end)}
      </mark>
    );
    at = end;
  }
  if (at < text.length) out.push(<Fragment key="tail">{text.slice(at)}</Fragment>);
  return out;
}

/** One line of a change in the chat: one number column, the sign, the text. */
export function ChatDiffRow({
  line,
  numbered,
  width,
  words,
  html,
}: {
  line: DiffLine;
  numbered: boolean;
  /** Characters the number column needs. */
  width: number;
  words?: readonly TextRange[];
  /** The text in its language's colours, changed words marked, once ready. */
  html?: string;
}) {
  if (line.kind === "hunk") {
    return <div className="select-none px-3 text-muted-foreground/70">⋯</div>;
  }
  const no = line.kind === "del" ? line.oldNo : line.newNo;
  const markClass = line.kind === "del" ? "diff-word-del" : "diff-word-add";
  return (
    <div className={cn("flex min-w-max", ROW_TONE[line.kind])}>
      {numbered ? (
        <span
          className="shrink-0 select-none pl-3 text-right tabular-nums text-muted-foreground/70"
          style={{ width: `calc(${width}ch + 0.75rem)` }}
        >
          {no ?? ""}
        </span>
      ) : null}
      <span className={cn("shrink-0 select-none px-2", SIGN_TONE[line.kind])}>{ROW_SIGN[line.kind]}</span>
      {html && line.text ? (
        <span className="whitespace-pre pr-3" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <span className="whitespace-pre pr-3">{withWords(line.text, words, markClass)}</span>
      )}
    </div>
  );
}
