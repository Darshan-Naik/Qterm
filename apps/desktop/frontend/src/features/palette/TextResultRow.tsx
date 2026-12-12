import type { ReactNode } from "react";
import type { SearchMatch } from "@/features/files";
import { getFileIcon } from "@/features/files";
import { cn } from "@/lib/utils";

function markQuery(snippet: string, query: string, caseSensitive: boolean): ReactNode {
  const q = query.trim();
  if (!q) return snippet;
  const hay = caseSensitive ? snippet : snippet.toLowerCase();
  const needle = caseSensitive ? q : q.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + needle.length)) {
    if (at > cursor) parts.push(snippet.slice(cursor, at));
    parts.push(
      <mark key={at} className="rounded-[2px] bg-primary/25 text-foreground">
        {snippet.slice(at, at + needle.length)}
      </mark>,
    );
    cursor = at + needle.length;
  }
  if (cursor < snippet.length) parts.push(snippet.slice(cursor));
  return parts;
}

/** A text search hit: the matching line with the query marked, and where it is. */
export function TextResultRow({ match, query, caseSensitive }: { match: SearchMatch; query: string; caseSensitive: boolean }) {
  const { Icon, className } = getFileIcon(match.path);
  return (
    <>
      <Icon className={cn("size-4 shrink-0", className)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-mono text-[12px]">{markQuery(match.snippet.trim(), query, caseSensitive)}</span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
          {match.path}:{match.line}
        </span>
      </span>
    </>
  );
}
