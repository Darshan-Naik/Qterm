import { useState } from "react";
import { toggled } from "./collapsedSections";

/**
 * Which sections are folded. A search opens every section with a match, and
 * those fold on their own: what was folded before it is back once it is cleared.
 */
export function useCollapsedSections(searching: boolean) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [inSearch, setInSearch] = useState<ReadonlySet<string>>(new Set());
  if (!searching && inSearch.size > 0) setInSearch(new Set());

  return {
    isCollapsed: (name: string) => (searching ? inSearch : collapsed).has(name),
    toggle: (name: string) => (searching ? setInSearch : setCollapsed)((cur) => toggled(cur, name)),
  };
}
