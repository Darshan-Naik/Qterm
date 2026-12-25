import { useEffect, useMemo, useState } from "react";
import { Command } from "cmdk";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SearchCommand } from "@/components/ui/search-command";
import { openAbsoluteFile } from "../open";
import { UsageRow } from "./UsageRow";
import { countFiles, filterUsages, type Usage } from "./usages";
import { closeUsages, useUsagesPanel } from "./usagesStore";

/** Rows drawn at once; typing narrows the rest down. */
const MAX_ROWS = 300;

const NOUNS = { usages: "usages", definitions: "definitions" } as const;

/** Every place a name or a file is used, or the definitions to pick from. */
export function UsagesPanel() {
  const { open, mode, title, items, loading } = useUsagesPanel();
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (open) setQuery("");
  }, [open, title]);

  const found = useMemo(() => filterUsages(items, query), [items, query]);
  const files = useMemo(() => countFiles(found), [found]);
  const noun = NOUNS[mode];
  const heading = title ? `${noun[0].toUpperCase()}${noun.slice(1)} of ${title}` : `Find ${noun}`;

  const pick = (usage: Usage) => {
    closeUsages();
    openAbsoluteFile(usage.absPath, usage.line, usage.column);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeUsages()}>
      <DialogContent
        position="top"
        size="lg"
        showClose={false}
        className="flex flex-col overflow-hidden rounded-lg p-0 shadow-xl"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">{heading}</DialogTitle>
        <SearchCommand className="flex min-h-0 max-h-full flex-col overflow-hidden bg-popover" label={heading}>
          <div className="flex shrink-0 items-center gap-2 pl-3.5 pr-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              placeholder={heading}
              className="h-11 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            />
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/70">
              {loading ? "Searching…" : `${found.length} in ${files} ${files === 1 ? "file" : "files"}`}
            </span>
          </div>
          <div className="mx-3 h-px shrink-0 bg-secondary" />
          <Command.List className="min-h-0 max-h-[50vh] flex-1 overflow-auto p-2">
            {found.length === 0 ? (
              <div className="px-2 py-6 text-center text-[13px] text-muted-foreground">
                {loading ? `Finding ${noun}…` : `No matching ${noun}`}
              </div>
            ) : (
              found.slice(0, MAX_ROWS).map((usage) => {
                const id = `${usage.absPath}:${usage.line}:${usage.column}`;
                return (
                  <Command.Item
                    key={id}
                    value={id}
                    onSelect={() => pick(usage)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] aria-selected:bg-accent"
                  >
                    <UsageRow usage={usage} />
                  </Command.Item>
                );
              })
            )}
            {found.length > MAX_ROWS ? (
              <div className="px-2.5 py-2 text-[11px] text-muted-foreground">
                First {MAX_ROWS} shown. Type to narrow.
              </div>
            ) : null}
          </Command.List>
        </SearchCommand>
      </DialogContent>
    </Dialog>
  );
}
