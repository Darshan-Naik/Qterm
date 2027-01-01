import { Archive, Paperclip, X } from "lucide-react";
import { ProjectDot } from "@/components/project";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { splitCheckoutId } from "@/lib/checkout";
import { formatTime } from "@/lib/formatTime";
import { useUI } from "@/store/ui";
import { readablePrompt } from "./readable";

/** A stashed prompt as the list shows it: its attachments by name only. */
export type StashedPrompt = {
  id: string;
  text: string;
  attachments: string[] | null;
  projectId?: string;
  createdAt: number;
};

const labelOf = ({ text, attachments }: StashedPrompt) =>
  readablePrompt(text).replace(/\s+/g, " ").trim() || attachments?.[0] || "Empty prompt";

type StashMenuProps = {
  stashed: StashedPrompt[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTake: (id: string) => void;
  onRemove: (id: string) => void;
  /** Back to the box, whether or not one was taken. */
  onClosed: () => void;
};

/** The prompts set aside, in a message box's toolbar. */
export function StashMenu({ stashed, open, onOpenChange, onTake, onRemove, onClosed }: StashMenuProps) {
  const projects = useUI((s) => s.projects);
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        aria-label={`Stashed prompts: ${stashed.length}`}
        title="Stashed prompts (⌘S)"
        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs tabular-nums text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring data-[state=open]:bg-accent"
      >
        <Archive className="size-3.5" />
        {stashed.length}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="top"
        className="max-h-80 w-96 overflow-y-auto"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed();
        }}
      >
        <DropdownMenuLabel className="text-meta font-normal text-muted-foreground">Stashed prompts</DropdownMenuLabel>
        {stashed.map((prompt) => {
          const projectId = prompt.projectId ? splitCheckoutId(prompt.projectId).projectId : "";
          const project = projectId ? projects.find((p) => p.id === projectId) : undefined;
          return (
            <DropdownMenuItem key={prompt.id} onSelect={() => onTake(prompt.id)} className="group/stash gap-2">
              <span className="flex size-2 shrink-0" title={project?.name}>
                {project ? <ProjectDot color={project.color} className="size-2" /> : null}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs">{labelOf(prompt)}</span>
              {prompt.attachments?.length ? (
                <span className="flex shrink-0 items-center gap-0.5 text-meta text-muted-foreground">
                  <Paperclip className="size-3" />
                  {prompt.attachments.length}
                </span>
              ) : null}
              <span className="shrink-0 text-meta tabular-nums text-muted-foreground group-hover/stash:hidden group-focus-within/stash:hidden pointer-coarse:hidden">
                {formatTime(prompt.createdAt)}
              </span>
              <button
                type="button"
                // Not a pick of the row it is in.
                onPointerUp={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onRemove(prompt.id);
                }}
                aria-label="Delete stashed prompt"
                title="Delete"
                className="hidden size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-destructive group-hover/stash:flex group-focus-within/stash:flex pointer-coarse:flex"
              >
                <X className="size-3" />
              </button>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
