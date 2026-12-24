import { fetchProjectFiles, type HeldFiles } from "./promptSources";
import { useQueryWhen } from "@/queries/useQueryWhen";

const NO_FILES: string[] = [];
// What each project's list was last time, so an unchanged one isn't sent again.
// Kept here: reading a query from inside its own fetcher starts it over.
const held = new Map<string, HeldFiles>();

async function refresh(projectId: string): Promise<HeldFiles> {
  const next = await fetchProjectFiles(projectId, held.get(projectId));
  held.set(projectId, next);
  return next;
}

/** The project's files, for @ mentions. */
export function useProjectFiles(projectId: string | undefined, enabled: boolean): string[] {
  const key = ["project-files", projectId || ""] as const;
  const { data } = useQueryWhen<HeldFiles>(key, {
    fetcher: () => refresh(projectId || ""),
    enabled: !!projectId && enabled,
    staleTime: 10_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
  return data?.items ?? NO_FILES;
}
