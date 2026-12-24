import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { PROVIDER_FILTERS, type ProviderFilter } from "./providerList";

type ProviderSearchProps = {
  query: string;
  onQuery: (query: string) => void;
  filter: ProviderFilter;
  onFilter: (filter: ProviderFilter) => void;
};

/** Finds an agent among the many the app knows. */
export function ProviderSearch({ query, onQuery, filter, onFilter }: ProviderSearchProps) {
  return (
    <div className="flex items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="h-8 pl-8 text-[12.5px]"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Search agents…"
          aria-label="Search agents"
        />
      </div>
      <Segmented label="Show" value={filter} options={PROVIDER_FILTERS} onChange={onFilter} />
    </div>
  );
}
