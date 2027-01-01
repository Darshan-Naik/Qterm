import { useRef, useState, type ReactNode } from "react";
import { Command } from "cmdk";
import { Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchCommand } from "@/components/ui/search-command";
import { isTouch } from "@/lib/narrow";
import { cn } from "@/lib/utils";

/**
 * One part of the breadcrumb: its name, and on a click the others there are in
 * its place, to search and switch to. What is listed is drawn only while open.
 */
export function CrumbMenu({
  label,
  hint,
  icon,
  current,
  children,
}: {
  label: string;
  /** What picking does: "Switch project". Names the menu and its search box. */
  hint: string;
  icon?: ReactNode;
  /** The last part: where the window is. */
  current: boolean;
  children: (query: string, close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const change = (next: boolean) => {
    setOpen(next);
    if (next) setQuery("");
  };

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={hint}
          aria-label={`${hint}: ${label}`}
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" || open) return;
            e.preventDefault();
            change(true);
          }}
          className={cn(
            "inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 leading-none transition-colors titlebar-no-drag hover:bg-hover hover:text-foreground focus-ring data-[state=open]:bg-accent data-[state=open]:text-accent-foreground",
            current ? "font-medium text-foreground/95" : "max-w-40 text-foreground/75"
          )}
        >
          {icon}
          {/* Keyed by text so a new name slides in. */}
          <span key={label} className="motion-crumb min-w-0 truncate py-0.5">
            {label}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        className="w-64 p-1"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          // On a phone that would bring the keyboard up over the list.
          if (!isTouch()) inputRef.current?.focus();
        }}
        // What was picked takes the keyboard (lib/panelFocus), not the crumb.
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <SearchCommand label={hint} className="flex min-h-0 flex-col">
          <div className="flex shrink-0 items-center gap-1.5 border-b border-border/60 px-2 pb-1.5 pt-1">
            <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <Command.Input
              ref={inputRef}
              value={query}
              onValueChange={setQuery}
              placeholder={hint}
              className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/70"
            />
          </div>
          <Command.List className="max-h-72 overflow-y-auto overscroll-contain pt-1">
            {children(query, () => setOpen(false))}
          </Command.List>
        </SearchCommand>
      </PopoverContent>
    </Popover>
  );
}
