import { useMemo, useState } from "react";
import { Settings2, SquareTerminal } from "lucide-react";
import { PaletteEmpty, PaletteShell, type PaletteHint } from "@/components/palette";
import { MatchText } from "@/components/ui/match-text";
import { fuzzySearch, type FuzzyKey } from "@/lib/fuzzy";
import { formatChords } from "@/lib/shortcuts";
import { focusedProjectId, insertSnippet, snippetsFor } from "@/lib/snippets";
import { cn } from "@/lib/utils";
import { openSettings, uiStore, useUI, type Snippet } from "@/store/ui";

const HINTS: readonly PaletteHint[] = [
  { keys: "↑↓", label: "Navigate" },
  { keys: "↵", label: "Insert" },
  { keys: "Esc", label: "Close" },
];

const SNIPPET_KEYS: readonly FuzzyKey<Snippet>[] = [
  { text: (s) => s.name },
  { text: (s) => s.keyword ?? "", weight: 0.7 },
  { text: (s) => s.body, weight: 0.4 },
];

type Row =
  | { kind: "snippet"; snippet: Snippet; indexes?: readonly number[] }
  | { kind: "manage" };

export function SnippetPalette() {
  const open = useUI((s) => s.snippetsOpen);
  const allSnippets = useUI((s) => s.snippets);
  // The focused project's snippets first, then the global ones.
  const snippets = useMemo(
    () => (open ? snippetsFor(allSnippets, focusedProjectId()) : allSnippets),
    [allSnippets, open]
  );
  const [q, setQ] = useState("");

  const rows = useMemo<Row[]>(() => {
    const query = q.trim();
    const hits = query
      ? fuzzySearch(query, snippets, { keys: SNIPPET_KEYS })
      : snippets.map((snippet) => ({ item: snippet, score: 0, indexes: [] as readonly (readonly number[])[] }));
    const out: Row[] = hits.map(({ item, indexes }) => ({
      kind: "snippet",
      snippet: item,
      indexes: indexes[0],
    }));
    if (!query || "manage snippets settings".includes(query.toLowerCase())) {
      out.push({ kind: "manage" });
    }
    return out;
  }, [snippets, q]);

  const close = () => uiStore.set({ snippetsOpen: false });

  const runRow = (row: Row | undefined) => {
    if (!row) return;
    close();
    if (row.kind === "manage") {
      openSettings("snippets");
      return;
    }
    void insertSnippet(row.snippet);
  };

  return (
    <PaletteShell
      open={open}
      size="lg"
      onOpenChange={(v) =>
        uiStore.set({ snippetsOpen: v, paletteOpen: v ? false : uiStore.get().paletteOpen })
      }
      label="Insert snippet"
      query={q}
      onQueryChange={setQ}
      placeholder="Insert a snippet"
      status={snippets.length > 0 ? snippets.length : undefined}
      itemCount={rows.length}
      hints={HINTS}
      onSubmit={(index) => runRow(rows[index])}
    >
      {({ activeIndex, setActiveIndex, optionId }) =>
        rows.length === 0 ? (
          <PaletteEmpty>
            {snippets.length === 0 ? "No snippets yet. Add one in Settings." : "No matching snippets"}
          </PaletteEmpty>
        ) : (
          rows.map((row, index) => {
            const active = index === activeIndex;
            if (row.kind === "manage") {
              return (
                <button
                  key="manage"
                  id={optionId(index)}
                  type="button"
                  role="option"
                  aria-selected={active}
                  tabIndex={-1}
                  data-palette-index={index}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => runRow(row)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors",
                    active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground"
                  )}
                >
                  <Settings2 className="size-4 shrink-0" />
                  <span>Manage snippets</span>
                </button>
              );
            }
            const { snippet } = row;
            const preview = snippet.body.trim().split("\n")[0] || "Empty";
            const badge = snippet.keyword ? snippet.keyword : snippet.chord ? formatChords([snippet.chord]) : "";
            return (
              <button
                key={snippet.id}
                id={optionId(index)}
                type="button"
                role="option"
                aria-selected={active}
                tabIndex={-1}
                data-palette-index={index}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => runRow(row)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors",
                  active ? "bg-accent text-accent-foreground" : "text-foreground/90 hover:bg-hover"
                )}
              >
                <SquareTerminal className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate font-medium">
                      <MatchText text={snippet.name} indexes={row.indexes} />
                    </span>
                    {badge ? <span className="shrink-0 text-meta text-muted-foreground">{badge}</span> : null}
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-xs text-muted-foreground">{preview}</span>
                </span>
              </button>
            );
          })
        )
      }
    </PaletteShell>
  );
}
