import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveFolder } from "@/hooks/useLiveFolder";
import { checkoutFolder } from "@/lib/checkout";
import { useUI } from "@/store/ui";
import { readDeviceList, writeDeviceJSON } from "@/lib/deviceStore";
import { FsReadDir } from "../../../wailsjs/go/main/App";
import type { DirEntry } from "./types";
import { parentOf } from "./treeModel";

type Listing = { root: DirEntry[] | null; children: Record<string, DirEntry[]> };

/** How often an open tree re-reads where file changes can't be followed. */
const POLL_MS = 10_000;

// The last listing per checkout: a tree opens on it and refreshes behind it.
const lastListing = new Map<string, Listing>();

const expandedKey = (checkout: string) => `qterm.files.expanded.${checkout}`;

function readExpanded(checkout: string): Set<string> {
  return new Set(readDeviceList(expandedKey(checkout)));
}

function writeExpanded(checkout: string, expanded: Set<string>) {
  writeDeviceJSON(expandedKey(checkout), [...expanded]);
}

const sameEntries = (a: DirEntry[] | undefined, b: DirEntry[]) =>
  !!a &&
  a.length === b.length &&
  a.every((e, i) => e.path === b[i].path && e.kind === b[i].kind && !!e.ignored === !!b[i].ignored);

async function readDir(checkout: string, path: string): Promise<DirEntry[]> {
  try {
    return ((await FsReadDir(checkout, path)) as DirEntry[]) || [];
  } catch {
    return [];
  }
}

/**
 * A checkout's folder listings and which folders are open. Opens on the last
 * listing, re-reads every open folder on refresh (keeping them open), and
 * refreshes as files change and when the app comes back.
 */
export function useFileTreeData(checkout: string) {
  const [listing, setListing] = useState<Listing>(
    () => lastListing.get(checkout) ?? { root: null, children: {} },
  );
  const [expanded, setExpandedState] = useState<Set<string>>(() => readExpanded(checkout));
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const checkoutRef = useRef(checkout);

  useEffect(() => {
    if (checkoutRef.current === checkout) return;
    checkoutRef.current = checkout;
    setListing(lastListing.get(checkout) ?? { root: null, children: {} });
    setExpandedState(readExpanded(checkout));
  }, [checkout]);

  const apply = useCallback(
    (id: string, update: (prev: Listing) => Listing) => {
      if (id !== checkoutRef.current) return;
      setListing((prev) => {
        const next = update(prev);
        if (next !== prev) lastListing.set(id, next);
        return next;
      });
    },
    [],
  );

  const refresh = useCallback(async () => {
    const id = checkoutRef.current;
    const open = [...expandedRef.current];
    const [root, ...lists] = await Promise.all([readDir(id, ""), ...open.map((dir) => readDir(id, dir))]);
    apply(id, (prev) => {
      const rootChanged = !sameEntries(prev.root ?? undefined, root);
      let changed = rootChanged;
      const children = { ...prev.children };
      open.forEach((dir, i) => {
        if (!sameEntries(children[dir], lists[i])) {
          children[dir] = lists[i];
          changed = true;
        }
      });
      return changed ? { root: rootChanged ? root : prev.root, children } : prev;
    });
  }, [apply]);

  const loadDir = useCallback(
    async (dir: string) => {
      const id = checkoutRef.current;
      const list = await readDir(id, dir);
      apply(id, (prev) => (sameEntries(prev.children[dir], list) ? prev : { ...prev, children: { ...prev.children, [dir]: list } }));
    },
    [apply],
  );

  const setExpanded = useCallback(
    (path: string, open: boolean) => {
      setExpandedState((prev) => {
        if (prev.has(path) === open) return prev;
        const next = new Set(prev);
        if (open) next.add(path);
        else next.delete(path);
        writeExpanded(checkoutRef.current, next);
        return next;
      });
      if (open) void loadDir(path);
    },
    [loadDir],
  );

  const collapseAll = useCallback(() => {
    setExpandedState((prev) => {
      if (prev.size === 0) return prev;
      const empty = new Set<string>();
      writeExpanded(checkoutRef.current, empty);
      return empty;
    });
  }, []);

  /** Open every folder leading to a path (to show a file opened elsewhere). */
  const revealPath = useCallback(
    (path: string) => {
      const dirs: string[] = [];
      for (let dir = parentOf(path); dir; dir = parentOf(dir)) dirs.push(dir);
      for (const dir of dirs.reverse()) setExpanded(dir, true);
    },
    [setExpanded],
  );

  useEffect(() => {
    void refresh();
  }, [checkout, refresh]);
  const root = useUI((s) => checkoutFolder(checkout, s.projects));
  useLiveFolder(root || undefined, () => void refresh(), { pollMs: POLL_MS });

  return {
    root: listing.root,
    children: listing.children,
    expanded,
    setExpanded,
    collapseAll,
    revealPath,
    refresh,
  };
}
