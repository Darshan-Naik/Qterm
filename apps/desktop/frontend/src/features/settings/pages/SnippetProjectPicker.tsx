import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { projectAccent } from "@/lib/projectColors";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";

/** Where a snippet is offered: every project, or one. */
export function SnippetProjectPicker({ value, onChange }: { value?: string; onChange: (projectId?: string) => void }) {
  const projects = useUI((s) => s.projects);
  const current = value ? projects.find((p) => p.id === value) : undefined;
  const dot = (color?: string) => (
    <span
      className="size-2 shrink-0 rounded-full bg-muted-foreground/40"
      style={color ? { backgroundColor: projectAccent(color) } : undefined}
    />
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Snippet project"
          className={cn(
            "flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-input/90 bg-background/60 px-3 text-left text-[13px] shadow-xs transition-[border-color,background-color] duration-150 hover:border-foreground/20 hover:bg-background/80",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25",
          )}
        >
          {current ? dot(current.color) : null}
          <span className="min-w-0 flex-1 truncate">{current ? current.name : value ? "Removed project" : "All projects"}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[14rem]">
        <DropdownMenuItem onSelect={() => onChange(undefined)}>All projects</DropdownMenuItem>
        {projects.length ? <DropdownMenuSeparator /> : null}
        {projects.map((p) => (
          <DropdownMenuItem key={p.id} onSelect={() => onChange(p.id)}>
            {dot(p.color)}
            <span className="truncate">{p.name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
