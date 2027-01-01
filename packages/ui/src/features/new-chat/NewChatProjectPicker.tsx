import { Check, ChevronDown, Folder, FolderPlus, House } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { projectAccent } from "@/lib/projectColors";
import { cn } from "@/lib/utils";
import { isMachineHome } from "@/lib/machineNames";
import type { ProjectInfo } from "@/store/ui";
import { NEW_CHAT_CHIP_CLASS } from "./chipClass";

type NewChatProjectPickerProps = {
  projects: ProjectInfo[];
  /** Empty is Home. */
  projectId: string;
  onPick: (projectId: string) => void;
  onAdd: () => void;
  className?: string;
};

/** Where it runs on the machine picked: Home or a project, each with its colour, or a folder added as one. */
export function NewChatProjectPicker({ projects, projectId, onPick, onAdd, className }: NewChatProjectPickerProps) {
  const project = projects.find((p) => p.id === projectId);
  // A machine's Home is a project there, and stands where this Mac's does.
  const farHome = projects.find((p) => isMachineHome(p.id));
  const rest = projects.filter((p) => p !== farHome);
  const atHome = !project || project === farHome;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Project" className={cn(NEW_CHAT_CHIP_CLASS, className)}>
        {project && !atHome ? (
          <Folder className="size-3.5 shrink-0" style={{ color: projectAccent(project.color) }} />
        ) : (
          <House className="size-3.5 shrink-0" />
        )}
        <span className="truncate">{project && !atHome ? project.name : "Home"}</span>
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="max-h-96 w-60 overflow-y-auto">
        <DropdownMenuItem onSelect={() => onPick(farHome?.id ?? "")} className="gap-2">
          <House className="size-3.5 shrink-0 opacity-70" />
          <span className="min-w-0 flex-1 truncate">Home</span>
          {atHome ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
        </DropdownMenuItem>
        {rest.length > 0 ? <DropdownMenuSeparator /> : null}
        {rest.map((p) => (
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
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onAdd} className="gap-2">
          <FolderPlus className="size-3.5 shrink-0 opacity-70" />
          Add project
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
