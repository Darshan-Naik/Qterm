import { useEffect, useState } from "react";
import { FsListFiles, FsSearchInFiles, ListProjectSymbols } from "../../../wailsjs/go/main/App";
import type { ProjectSymbol, SearchMatch, SearchOptions } from "@/features/files";

// Quick open opens on its last answers and refreshes them behind: the file
// list, symbols and the last text search are kept per project here. The
// backend keeps its own short cache and drops it when files change.
const filesByProject = new Map<string, string[]>();
const symbolsByProject = new Map<string, ProjectSymbol[]>();
const textResults = new Map<string, SearchMatch[]>();

const EMPTY: never[] = [];

/** The project's files: the last list at once, then a fresh read while open. */
export function useProjectFiles(projectId: string | null, open: boolean) {
  const [files, setFiles] = useState<string[]>(() => (projectId && filesByProject.get(projectId)) || EMPTY);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!projectId) {
      setFiles(EMPTY);
      return;
    }
    setFiles(filesByProject.get(projectId) || EMPTY);
    if (!open) return;
    let alive = true;
    setLoading(true);
    void FsListFiles(projectId)
      .then((list) => {
        if (!alive) return;
        const next = list || EMPTY;
        const prev = filesByProject.get(projectId);
        // Same list: keep the old array so the search index is reused.
        if (prev && prev.length === next.length && prev.every((p, i) => p === next[i])) return;
        filesByProject.set(projectId, next);
        setFiles(next);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [projectId, open]);

  return { files, loading };
}

export function useProjectSymbols(projectId: string | null, enabled: boolean) {
  const [symbols, setSymbols] = useState<ProjectSymbol[]>(() => (projectId && symbolsByProject.get(projectId)) || EMPTY);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!projectId) {
      setSymbols(EMPTY);
      return;
    }
    setSymbols(symbolsByProject.get(projectId) || EMPTY);
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    void ListProjectSymbols(projectId)
      .then((list) => {
        if (!alive) return;
        const next = (list || EMPTY) as ProjectSymbol[];
        symbolsByProject.set(projectId, next);
        setSymbols(next);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [projectId, enabled]);

  return { symbols, loading };
}

const TEXT_DEBOUNCE_MS = 140;

/** Text search over the project. Shows the last results for the same search at once. */
export function useTextSearch(projectId: string | null, query: string, opts: SearchOptions, enabled: boolean) {
  const q = query.trim();
  const key = JSON.stringify([projectId, q, opts]);
  const [matches, setMatches] = useState<SearchMatch[]>(() => textResults.get(key) || EMPTY);
  const [loading, setLoading] = useState(false);
  const tooShort = q.length < 2;

  useEffect(() => {
    if (!enabled || !projectId || tooShort) {
      setLoading(false);
      if (tooShort) setMatches(EMPTY);
      return;
    }
    const cached = textResults.get(key);
    if (cached) setMatches(cached);
    let alive = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void FsSearchInFiles(projectId, q, opts)
        .then((hits) => {
          if (!alive) return;
          const next = (hits || EMPTY) as SearchMatch[];
          textResults.set(key, next);
          if (textResults.size > 40) textResults.delete(textResults.keys().next().value as string);
          setMatches(next);
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, cached ? 0 : TEXT_DEBOUNCE_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // key covers projectId, q and opts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, tooShort]);

  return { matches, loading, tooShort };
}
