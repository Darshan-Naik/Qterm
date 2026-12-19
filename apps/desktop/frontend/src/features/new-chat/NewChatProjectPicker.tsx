import { Check, ChevronDown, Folder, House } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { projectAccent } from "@/lib/projectColors";
import type { ProjectInfo } from "@/store/ui";
import { NEW_CHAT_CHIP_CLASS } from "./chipClass";

type NewChatProjectPickerProps = {
  projects: ProjectInfo[];
  /** Empty is Home. */
  projectId: string;
  onPick: (projectId: string) => void;
};

/** Where it runs: Home or a project, each with its colour. */
export function NewChatProjectPicker({ projects, projectId, onPick }: NewChatProjectPickerProps) {
  const project = projects.find((p) => p.id === projectId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Project" className={NEW_CHAT_CHIP_CLASS}>
        {project ? (
          <Folder className="size-3.5 shrink-0" style={{ color: projectAccent(project.color) }} />
        ) : (
          <House className="size-3.5 shrink-0" />
        )}
        <span className="truncate">{project?.name ?? "Home"}</span>
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="max-h-96 w-60 overflow-y-auto">
        <DropdownMenuItem onSelect={() => onPick("")} className="gap-2">
          <House className="size-3.5 shrink-0 opacity-70" />
          <span className="min-w-0 flex-1 truncate">Home</span>
          {!project ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
        </DropdownMenuItem>
        {projects.length > 0 ? <DropdownMenuSeparator /> : null}
        {projects.map((p) => (
          <DropdownMenuItem key={p.id} onSelect={() => onPick(p.id)} className="gap-2">
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-[3px]"
              style={{ backgroundColor: projectAccent(p.color) }}
            />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            {p.id === projectId ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
