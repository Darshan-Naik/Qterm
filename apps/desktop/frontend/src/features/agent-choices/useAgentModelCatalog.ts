import { ChatPermissionModes, ChatSessionModels } from "../../../wailsjs/go/main/App";
import { useQueryWhen } from "@/queries/useQueryWhen";

export type CatalogModel = { id: string; label: string; description?: string; efforts?: string[] };
export type CatalogProvider = { adapterId: string; name: string; models: CatalogModel[] };
export type CatalogMode = { id: string; label: string; hint?: string };

type Catalog = { providers: CatalogProvider[]; modes: CatalogMode[] };

/** Every agent's known models and the chat modes, for pickers outside a chat. */
export function useAgentModelCatalog(enabled = true): Catalog {
  const res = useQueryWhen(["agent-model-catalog"], {
    fetcher: async (): Promise<Catalog> => {
      const [snap, modes] = await Promise.all([
        ChatSessionModels("").catch(() => null),
        ChatPermissionModes().catch(() => []),
      ]);
      const providers = ((snap as { providers?: CatalogProvider[] } | null)?.providers ?? []).map(
        (p) => ({ adapterId: p.adapterId, name: p.name, models: p.models ?? [] })
      );
      return { providers, modes: (modes as CatalogMode[]) ?? [] };
    },
    enabled,
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
  return (res.data as Catalog | undefined) ?? { providers: [], modes: [] };
}
