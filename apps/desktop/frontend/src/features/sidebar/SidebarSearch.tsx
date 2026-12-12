import { Search, X } from "lucide-react";
import { useSetSidebarQuery, useSidebarQueryRaw } from "./SidebarFilter";

/** Quiet borderless filter for the projects and sessions column. */
export function SidebarSearch() {
  const raw = useSidebarQueryRaw();
  const setRaw = useSetSidebarQuery();

  return (
    <div className="group/search relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/45 transition-colors group-focus-within/search:text-muted-foreground" />
      <input
        value={raw}
        onChange={(event) => setRaw(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setRaw("");
            event.currentTarget.blur();
          }
        }}
        placeholder="Search"
        aria-label="Search sessions and projects"
        className="h-8 w-full rounded-md bg-transparent pl-8 pr-6 text-[13px] text-sidebar-foreground outline-none transition-colors placeholder:text-muted-foreground/45 hover:bg-muted/40 focus:bg-muted/50"
      />
      {raw ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => setRaw("")}
          className="absolute right-1.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}
