import type { SearchMatch } from "./types";

export function FilesSearchResults({
  matches,
  loading,
  onOpen,
}: {
  matches: SearchMatch[];
  loading: boolean;
  onOpen: (path: string, line: number) => void;
}) {
  if (loading && matches.length === 0) {
    return <p className="px-3 py-2 text-[11px] text-muted-foreground">Searching…</p>;
  }
  if (!loading && matches.length === 0) {
    return <p className="px-3 py-2 text-[11px] text-muted-foreground">No matches</p>;
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto py-1">
      {matches.map((m) => (
        <button
          key={`${m.path}:${m.line}:${m.column}`}
          type="button"
          className="flex w-full flex-col gap-0.5 px-3 py-1.5 text-left hover:bg-sidebar-accent/60"
          onClick={() => onOpen(m.path, m.line)}
        >
          <span className="truncate font-mono text-[11px] text-foreground">
            {m.path}
            <span className="text-muted-foreground">:{m.line}</span>
          </span>
          <span className="truncate text-[11px] text-muted-foreground">{m.snippet}</span>
        </button>
      ))}
    </div>
  );
}
