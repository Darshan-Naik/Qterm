import type { RefObject } from "react";
import { Search, X } from "lucide-react";
import { useSetSidebarQuery, useSidebarQueryRaw } from "./SidebarFilter";

type SidebarSearchProps = {
  inputRef: RefObject<HTMLInputElement | null>;
  /** Folds the field back to its icon. */
  onFold: () => void;
};

/** Quiet borderless filter for the projects and sessions column. */
export function SidebarSearch({ inputRef, onFold }: SidebarSearchProps) {
  const raw = useSidebarQueryRaw();
  const setRaw = useSetSidebarQuery();

  return (
    <div className="group/search relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70 transition-colors group-focus-within/search:text-muted-foreground" />
      <input
        ref={inputRef}
        value={raw}
        autoFocus
        onChange={(event) => setRaw(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setRaw("");
            onFold();
          }
        }}
        onBlur={(event) => {
          if (!event.currentTarget.value.trim()) onFold();
        }}
        data-sidebar-search=""
        placeholder="Search sessions"
        aria-label="Search sessions and projects"
        className="h-9 w-full rounded-md bg-transparent pl-8 pr-8 text-sm text-sidebar-foreground outline-none transition-colors placeholder:text-muted-foreground/70 hover:bg-hover focus:bg-muted/40 focus:placeholder:text-muted-foreground"
      />
      {raw ? (
        <button
          type="button"
          aria-label="Clear search"
          title="Clear search"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setRaw("");
            onFold();
          }}
          className="focus-ring absolute right-2 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}
