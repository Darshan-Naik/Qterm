import { Pencil, Trash2 } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { snippetCardPreview, snippetCardTitle, type Snippet } from "@/lib/snippets";
import { ShortcutKeys } from "../ui/ShortcutKeys";
import { useUI } from "@/store/ui";
import { projectAccent } from "@/lib/projectColors";

export function SnippetCard({
  snippet,
  onEdit,
  onDelete,
}: {
  snippet: Snippet;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const title = snippetCardTitle(snippet);
  const preview = snippetCardPreview(snippet);
  const keyword = snippet.keyword?.trim();
  const chords = snippet.chord ? [snippet.chord] : [];
  const project = useUI((s) => (snippet.projectId ? s.projects.find((p) => p.id === snippet.projectId) : undefined));

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="flex items-center gap-3 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium">{title}</div>
            {preview ? (
              <p className="mt-0.5 truncate font-mono text-[12px] text-muted-foreground">{preview}</p>
            ) : null}
          </div>
          {project ? (
            <span className="flex max-w-[9rem] shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
              <span
                className="size-1.5 shrink-0 rounded-full bg-muted-foreground/50"
                style={project.color ? { backgroundColor: projectAccent(project.color) } : undefined}
              />
              <span className="truncate">{project.name}</span>
            </span>
          ) : null}
          {keyword ? (
            <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-foreground/90">
              {keyword}
            </span>
          ) : null}
          {chords.length > 0 ? (
            <span className="shrink-0">
              <ShortcutKeys chords={chords} />
            </span>
          ) : null}
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              title="Edit snippet"
              aria-label={`Edit ${title}`}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
              onClick={onEdit}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Delete snippet"
              aria-label={`Delete ${title}`}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-destructive"
              onClick={onDelete}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-[10rem]">
        <ContextMenuItem onClick={onEdit}>
          <Pencil className="size-3.5 opacity-70" />
          Edit
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          onClick={onDelete}
        >
          <Trash2 className="size-3.5 opacity-70" />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
