import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { FindBar } from "@/components/ui/find-bar";
import { registerFindHandler } from "@/lib/findController";
import { parseDelimitedTable } from "./parseDelimited";
import { findInTable } from "./tableFind";
import { TablePreview } from "./TablePreview";

/** A table file with find in it, and how big it is in the bar above. */
export function TableFile({
  source,
  path,
  bar,
  isFront,
  onRestoreFocus,
}: {
  source: string;
  path: string;
  /** The end of the bar above the file. */
  bar: HTMLElement | null;
  isFront: () => boolean;
  onRestoreFocus?: () => void;
}) {
  const delimiter = path.toLowerCase().endsWith(".tsv") ? "\t" : undefined;
  const rows = useMemo(() => parseDelimitedTable(source, delimiter), [source, delimiter]);
  const columnCount = useMemo(() => rows.reduce((max, r) => Math.max(max, r.length), 0), [rows]);
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(0);
  const [query, setQuery] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [index, setIndex] = useState(0);
  const { matches, capped } = useMemo(
    () => findInTable(rows, open ? query : "", matchCase),
    [rows, open, query, matchCase],
  );
  const at = Math.min(index, matches.length - 1);

  useEffect(
    () =>
      registerFindHandler(
        "editor",
        () => {
          setOpen(true);
          setAsked((n) => n + 1);
          return true;
        },
        isFront,
      ),
    [isFront],
  );

  return (
    <>
      {bar && rows.length > 0
        ? createPortal(
            <span className="pr-1 font-mono tabular-nums">
              {(rows.length - 1).toLocaleString()} × {columnCount}
            </span>,
            bar,
          )
        : null}
      {open ? (
        <FindBar
          placeholder="Find in table"
          query={query}
          current={at}
          count={matches.length}
          capped={capped}
          focusToken={asked}
          matchCase={{
            on: matchCase,
            toggle: () => {
              setMatchCase((on) => !on);
              setIndex(0);
            },
          }}
          onQuery={(next) => {
            setQuery(next);
            setIndex(0);
          }}
          onStep={(by) => {
            if (matches.length > 0) setIndex((at + by + matches.length) % matches.length);
          }}
          onClose={() => {
            setOpen(false);
            setQuery("");
            onRestoreFocus?.();
          }}
        />
      ) : null}
      <TablePreview rows={rows} columnCount={columnCount} matches={matches} current={matches[at] ?? null} />
    </>
  );
}
