import { fetchProjectFiles, type HeldFiles } from "./promptSources";
import { useQueryWhen } from "@/queries/useQueryWhen";

const NO_FILES: string[] = [];
// What each checkout's list was last time, so an unchanged one isn't sent again.
// Kept here: reading a query from inside its own fetcher starts it over.
const held = new Map<string, HeldFiles>();

async function refresh(checkout: string): Promise<HeldFiles> {
  const next = await fetchProjectFiles(checkout, held.get(checkout));
  held.set(checkout, next);
  return next;
}

/** A checkout's files, for @ mentions. */
export function useProjectFiles(checkout: string | undefined, enabled: boolean): string[] {
  const key = ["project-files", checkout || ""] as const;
  const { data } = useQueryWhen<HeldFiles>(key, {
    fetcher: () => refresh(checkout || ""),
    enabled: !!checkout && enabled,
    staleTime: 10_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
  return data?.items ?? NO_FILES;
}
