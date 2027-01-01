import type { TextRun } from "./oddText";

type ApprovalTextProps = { text: string; split: (text: string) => TextRun[] };

/**
 * A request's text to the letter, left to right whatever is in it: a character
 * that can't be seen is a labelled chip, and what reads as something else is
 * underlined.
 */
export function ApprovalText({ text, split }: ApprovalTextProps) {
  return (
    <span dir="ltr" className="[unicode-bidi:isolate]">
      {split(text).map((run, i) =>
        !run.odd ? (
          <span key={i} className="[unicode-bidi:isolate]">
            {run.text}
          </span>
        ) : run.odd.label ? (
          <span
            key={i}
            title={run.odd.note}
            className="mx-0.5 inline-block rounded-sm border border-status-waiting/55 bg-status-waiting/15 px-1 font-mono text-micro font-medium leading-[1.35] text-foreground [unicode-bidi:isolate]"
          >
            {run.odd.label}
          </span>
        ) : (
          <span
            key={i}
            title={run.odd.note}
            className="rounded-sm bg-status-waiting/10 underline decoration-status-waiting decoration-wavy underline-offset-2 [unicode-bidi:isolate]"
          >
            {run.text}
          </span>
        )
      )}
    </span>
  );
}
