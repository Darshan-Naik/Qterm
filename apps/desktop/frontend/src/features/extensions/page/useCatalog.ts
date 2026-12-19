import { useEffect } from "react";
import { setQueryData, useQuery } from "qortex-query-react";
import { ListAppExtensionCatalog } from "../api";
import type { CatalogList } from "../types";

const KEY = ["appext-catalog"];
const REFRESH_MS = 5 * 60_000;
const EMPTY: CatalogList = { entries: [] };

/**
 * The extension catalog. Opens on the last answer (persisted) and reads
 * GitHub again behind it on every visit and every five minutes while shown.
 */
export function useCatalog() {
  const res = useQuery(KEY, {
    fetcher: () => ListAppExtensionCatalog(false),
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
    usePreviousDataOnError: true,
  });
  useEffect(() => {
    const timer = window.setInterval(() => void res.refetch(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [res.refetch]);
  return {
    data: (res.data as CatalogList | undefined) ?? EMPTY,
    fetching: res.isFetching,
    settled: res.status === "success" || res.status === "error",
  };
}

/** Skips the main process's 30s cache: the refresh button. */
export async function refreshCatalog(): Promise<void> {
  setQueryData(KEY, await ListAppExtensionCatalog(true));
}
