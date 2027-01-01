import { useEffect, useRef } from "react";
import { fetchQuery, useQuery } from "qortex-query-react";

type Options = NonNullable<Parameters<typeof fetchQuery>[1]>;

/**
 * useQuery for a query that is switched on by something: a menu opening, a
 * path becoming known. The library subscribes on the key alone and never
 * fetches when `enabled` turns true, so the first open would stay empty.
 *
 * It is fetched by key rather than through the result's `refetch`: an answer
 * restored from disk has none.
 */
export const useQueryWhen = ((key: string[], options: Options) => {
  const result = useQuery(key, options);
  const on = options.enabled ?? true;
  const id = JSON.stringify(key);
  const latest = useRef({ key, options });
  latest.current = { key, options };
  const before = useRef({ on, id });
  useEffect(() => {
    const { on: wasOn, id: wasId } = before.current;
    before.current = { on, id };
    // The library fetches for a key it first sees switched on.
    if (!on || (wasOn && wasId === id)) return;
    // A failure is in the query's own state.
    fetchQuery(latest.current.key, latest.current.options).catch(() => undefined);
  }, [on, id]);
  return result;
}) as unknown as typeof useQuery;
