import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { SearchSessionConversations } from "../../../wailsjs/go/main/App";
import {
  CONTENT_SEARCH_MIN,
  NO_CONTENT_MATCHES,
  contentMatchesFor,
  normalizeSidebarQuery,
  type ContentMatches,
  type ContentSearchResult,
} from "./sidebarQuery";

const CONTENT_SEARCH_DEBOUNCE_MS = 300;

const RawCtx = createContext("");
const SetRawCtx = createContext<(value: string) => void>(() => {});
const QueryCtx = createContext("");
const NowCtx = createContext(0);
const ReportCtx = createContext<(key: string, hit: boolean) => void>(() => {});
const MatchCtx = createContext<boolean | null>(null);
const ContentCtx = createContext<ContentMatches>({ ids: NO_CONTENT_MATCHES, pending: false });

const MATCH_KEYS = ["unbound", "projects", "orchestrators", "bots", "archive"] as const;

/** Search text for the left rail. Matching state stays inside the sidebar. */
export function SidebarFilterProvider({ children }: { children: ReactNode }) {
  const [raw, setRawState] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [hits, setHits] = useState<Record<string, boolean>>({});
  const query = normalizeSidebarQuery(raw);
  const [contentResult, setContentResult] = useState<ContentSearchResult>({
    query: "",
    ids: NO_CONTENT_MATCHES,
  });

  // Inside conversations too: title hits are instant, these land a moment
  // later and fold in underneath.
  useEffect(() => {
    if (query.length < CONTENT_SEARCH_MIN) return;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void SearchSessionConversations(query)
        .catch(() => [] as string[])
        .then((ids) => {
          if (!cancelled) setContentResult({ query, ids: new Set(ids || []) });
        });
    }, CONTENT_SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [query]);
  const content = useMemo(() => contentMatchesFor(query, contentResult), [query, contentResult]);

  const setRaw = useCallback((value: string) => {
    setRawState(value);
  }, []);

  const report = useCallback((key: string, hit: boolean) => {
    setHits((prev) => (prev[key] === hit ? prev : { ...prev, [key]: hit }));
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const anyHit = useMemo(() => {
    if (!query) return null;
    if (!MATCH_KEYS.every((key) => key in hits)) return null;
    return MATCH_KEYS.some((key) => hits[key]);
  }, [hits, query]);

  return (
    <RawCtx.Provider value={raw}>
      <SetRawCtx.Provider value={setRaw}>
        <QueryCtx.Provider value={query}>
          <NowCtx.Provider value={now}>
            <ReportCtx.Provider value={report}>
              <MatchCtx.Provider value={anyHit}>
                <ContentCtx.Provider value={content}>{children}</ContentCtx.Provider>
              </MatchCtx.Provider>
            </ReportCtx.Provider>
          </NowCtx.Provider>
        </QueryCtx.Provider>
      </SetRawCtx.Provider>
    </RawCtx.Provider>
  );
}

export function useSidebarQueryRaw(): string {
  return useContext(RawCtx);
}

export function useSetSidebarQuery(): (value: string) => void {
  return useContext(SetRawCtx);
}

/** Normalized query. Empty when the field is blank. */
export function useSidebarQuery(): string {
  return useContext(QueryCtx);
}

export function useSidebarNow(): number {
  return useContext(NowCtx);
}

/** True when every section has reported and at least one row matches. Null until then. */
export function useSidebarAnyHit(): boolean | null {
  return useContext(MatchCtx);
}

/** Sessions whose conversation mentions the query, and whether that search is still running. */
export function useSidebarContentMatches(): ContentMatches {
  return useContext(ContentCtx);
}

export function useReportSidebarHit(key: string, hit: boolean) {
  const report = useContext(ReportCtx);
  useEffect(() => {
    report(key, hit);
  }, [report, key, hit]);
}
