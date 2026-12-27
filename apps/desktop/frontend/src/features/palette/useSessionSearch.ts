import { useEffect, useState } from "react";
import { RefreshSessionSearch, SearchSessions } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { Hit } from "../../../bindings/qterm/internal/sessionsearch/models";

const NO_HITS: Hit[] = [];

/**
 * What a search in every session finds, best first. The last results stay up
 * until the next ones land, a keystroke later. It answers from what is indexed
 * already; anything said since is read behind it and asked about again.
 */
export function useSessionSearch(query: string, open: boolean): Hit[] {
  const [hits, setHits] = useState<Hit[]>(NO_HITS);
  const [news, setNews] = useState(0);

  useEffect(() => {
    if (!open) return;
    const off = EventsOn("sessions:indexed", () => setNews((n) => n + 1));
    void RefreshSessionSearch().catch(() => undefined);
    return () => off?.();
  }, [open]);

  useEffect(() => {
    if (!open || !query) {
      setHits(NO_HITS);
      return;
    }
    let stale = false;
    void SearchSessions(query)
      .then((found) => {
        if (!stale) setHits(found ?? NO_HITS);
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [open, query, news]);

  return hits;
}
