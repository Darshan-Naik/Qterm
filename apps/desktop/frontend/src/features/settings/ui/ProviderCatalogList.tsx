import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MissingProviderRow } from "./MissingProviderRow";
import { SegmentedChoice } from "./SegmentedChoice";
import { SettingCard } from "./SettingCard";

export type CatalogProvider = {
  id: string;
  name: string;
  description?: string;
  homepage?: string;
  featured?: boolean;
  features?: { chat?: boolean };
};

const FILTERS = [
  { value: "all", label: "All" },
  { value: "chat", label: "Chat view" },
];

/** Agents not on this machine yet: searchable, featured first, each with its installer. */
export function ProviderCatalogList({ providers }: { providers: CatalogProvider[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return providers
      .filter((p) => filter !== "chat" || p.features?.chat)
      .filter((p) => !q || `${p.name} ${p.id} ${p.description ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
  }, [providers, query, filter]);

  return (
    <>
      <div className="mb-2 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search agents…"
            aria-label="Search agents"
            className="h-8 pl-8 text-xs"
          />
        </div>
        <SegmentedChoice label="Filter agents" value={filter} options={FILTERS} onChange={setFilter} />
      </div>
      <SettingCard>
        {shown.length === 0 ? (
          <div className="px-4 py-4 text-[12px] text-muted-foreground">No agents match.</div>
        ) : (
          shown.map((p) => (
            <MissingProviderRow
              key={p.id}
              id={p.id}
              name={p.name}
              description={p.description}
              homepage={p.homepage}
              chat={Boolean(p.features?.chat)}
            />
          ))
        )}
      </SettingCard>
    </>
  );
}
