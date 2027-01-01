import type { ReactNode } from "react";

/** Text with matched character indexes highlighted. Consecutive indexes share one mark. */
export function MatchText({
  text,
  indexes,
  offset = 0,
}: {
  text: string;
  indexes?: readonly number[];
  offset?: number;
}) {
  if (!indexes || indexes.length === 0) return <>{text}</>;
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (let i = 0; i < indexes.length; i++) {
    const start = indexes[i] - offset;
    if (start < 0 || start >= text.length) continue;
    let end = start + 1;
    while (i + 1 < indexes.length && indexes[i + 1] - offset === end) {
      end++;
      i++;
    }
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(
      <mark key={start} className="rounded-sm bg-status-waiting/30 text-foreground">
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}
