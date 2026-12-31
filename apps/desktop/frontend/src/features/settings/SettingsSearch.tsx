import { useEffect, useRef, type RefObject } from "react";
import { cn } from "@/lib/utils";
import type { SettingHit } from "./searchSettings";
import { SettingsSearchField } from "./ui/SettingsSearchField";

/** The box over the page list. Down and Up move through what it found, Enter goes there. */
export function SettingsSearch({
  inputRef,
  query,
  onQuery,
  hits,
  at,
  onAt,
  onPick,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQuery: (query: string) => void;
  hits: SettingHit[];
  at: number;
  onAt: (index: number) => void;
  onPick: (hit: SettingHit) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    listRef.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at, hits]);

  return (
    <>
      <SettingsSearchField
        ref={inputRef}
        value={query}
        onChange={onQuery}
        placeholder="Search settings"
        className="mb-3 px-0.5"
        onKeyDown={(e) => {
          if (!hits.length) return;
          if (e.key === "Enter") onPick(hits[at]);
          else if (e.key === "ArrowDown") onAt((at + 1) % hits.length);
          else if (e.key === "ArrowUp") onAt((at - 1 + hits.length) % hits.length);
          else return;
          e.preventDefault();
        }}
      />
      {!query.trim() ? null : hits.length === 0 ? (
        <p className="px-2.5 py-2 text-xs text-muted-foreground">Nothing matches.</p>
      ) : (
        <ul ref={listRef} className="flex flex-col gap-0.5" aria-label="Search results">
          {hits.map((hit, i) => (
            <li key={`${hit.page.id}/${hit.rowId}`}>
              <button
                type="button"
                onClick={() => onPick(hit)}
                className={cn(
                  "flex w-full cursor-pointer flex-col items-start rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-hover focus-ring",
                  i === at && "bg-accent",
                )}
              >
                <span className="w-full truncate text-sm font-medium">{hit.label}</span>
                {hit.rowId ? <span className="text-meta text-muted-foreground">{hit.page.label}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
