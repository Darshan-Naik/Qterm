import { useCallback, useEffect, useRef, useState } from "react";
import { FsReadDir } from "../../../wailsjs/go/main/App";
import type { DirEntry } from "./types";
import { parentOf } from "./treeModel";

type Listing = { root: DirEntry[] | null; children: Record<string, DirEntry[]> };

/** How often an open tree re-reads what it shows, so agents' edits appear. */
const POLL_MS = 10_000;
/** Focus and visibility refreshes closer together than this are merged. */
const FOCUS_THROTTLE_MS = 1_000;

// The last listing per project: a tree opens on it and refreshes behind it.
const lastListing = new Map<string, Listing>();

const expandedKey = (projectId: string) => `qterm.files.expanded.${projectId}`;

function readExpanded(projectId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(expandedKey(projectId));
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : []);
  } catch {
    return new Set();
  }
}

function writeExpanded(projectId: string, expanded: Set<string>) {
  try {
    window.localStorage.setItem(expandedKey(projectId), JSON.stringify([...expanded]));
  } catch {
    /* storage off: expansion just isn't remembered */
  }
}

const sameEntries = (a: DirEntry[] | undefined, b: DirEntry[]) =>
  !!a &&
  a.length === b.length &&
  a.every((e, i) => e.path === b[i].path && e.kind === b[i].kind && !!e.ignored === !!b[i].ignored);

async function readDir(projectId: string, path: string): Promise<DirEntry[]> {
  try {
    return ((await FsReadDir(projectId, path)) as DirEntry[]) || [];
  } catch {
    return [];
  }
}

/**
 * A project's folder listings and which folders are open. Opens on the last
 * listing, re-reads every open folder on refresh (keeping them open), and
 * refreshes on window focus, when the app becomes visible, and on a slow poll.
 */
export function useFileTreeData(projectId: string) {
  const [listing, setListing] = useState<Listing>(
    () => lastListing.get(projectId) ?? { root: null, children: {} },
  );
  const [expanded, setExpandedState] = useState<Set<string>>(() => readExpanded(projectId));
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const projectRef = useRef(projectId);

  useEffect(() => {
    if (projectRef.current === projectId) return;
    projectRef.current = projectId;
    setListing(lastListing.get(projectId) ?? { root: null, children: {} });
    setExpandedState(readExpanded(projectId));
  }, [projectId]);

  const apply = useCallback(
    (pid: string, update: (prev: Listing) => Listing) => {
      if (pid !== projectRef.current) return;
      setListing((prev) => {
        const next = update(prev);
        if (next !== prev) lastListing.set(pid, next);
        return next;
      });
    },
    [],
  );

  const refresh = useCallback(async () => {
    const pid = projectRef.current;
    const open = [...expandedRef.current];
    const [root, ...lists] = await Promise.all([readDir(pid, ""), ...open.map((dir) => readDir(pid, dir))]);
    apply(pid, (prev) => {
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
      const pid = projectRef.current;
      const list = await readDir(pid, dir);
      apply(pid, (prev) => (sameEntries(prev.children[dir], list) ? prev : { ...prev, children: { ...prev.children, [dir]: list } }));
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
        writeExpanded(projectRef.current, next);
        return next;
      });
      if (open) void loadDir(path);
    },
    [loadDir],
  );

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
    let last = Date.now();
    const onWake = () => {
      if (document.hidden || Date.now() - last < FOCUS_THROTTLE_MS) return;
      last = Date.now();
      void refresh();
    };
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      last = Date.now();
      void refresh();
    }, POLL_MS);
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [projectId, refresh]);

  return {
    root: listing.root,
    children: listing.children,
    expanded,
    setExpanded,
    revealPath,
    refresh,
  };
}
