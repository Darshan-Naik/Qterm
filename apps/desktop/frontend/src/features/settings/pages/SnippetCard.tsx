import { Pencil, Trash2 } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { IconButton } from "@/components/ui/icon-button";
import { projectAccent } from "@/lib/projectColors";
import { snippetCardPreview, snippetCardTitle, type Snippet } from "@/lib/snippets";
import { useUI } from "@/store/ui";
import { ShortcutKeys } from "../shortcuts/ShortcutKeys";

export function SnippetCard({
  snippet,
  disabled = false,
  onEdit,
  onDelete,
}: {
  snippet: Snippet;
  disabled?: boolean;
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
        <div className="flex items-center gap-3 px-5 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{title}</div>
            {preview ? (
              <p className="mt-0.5 truncate font-mono text-meta text-muted-foreground" title={snippet.body}>
                {preview}
              </p>
            ) : null}
          </div>
          {project ? (
            <span className="flex max-w-[9rem] shrink-0 items-center gap-1.5 text-meta text-muted-foreground">
              <span
                className="size-1.5 shrink-0 rounded-full bg-muted-foreground/50"
                style={project.color ? { backgroundColor: projectAccent(project.color) } : undefined}
              />
              <span className="truncate">{project.name}</span>
            </span>
          ) : null}
          {keyword ? (
            <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 font-mono text-meta text-foreground/90">
              {keyword}
            </span>
          ) : null}
          {chords.length > 0 ? (
            <span className="shrink-0">
              <ShortcutKeys chords={chords} />
            </span>
          ) : null}
          <div className="flex shrink-0 items-center gap-0.5">
            <IconButton
              size="md"
              label="Edit snippet"
              aria-label={`Edit ${title}`}
              data-snippet-trigger={snippet.id}
              disabled={disabled}
              onClick={onEdit}
            >
              <Pencil />
            </IconButton>
            <IconButton
              size="md"
              label="Delete snippet"
              aria-label={`Delete ${title}`}
              tone="danger"
              disabled={disabled}
              onClick={onDelete}
            >
              <Trash2 />
            </IconButton>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-[10rem]">
        <ContextMenuItem disabled={disabled} onClick={onEdit}>
          <Pencil className="size-3.5" />
          Edit
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem tone="danger" disabled={disabled} onClick={onDelete}>
          <Trash2 className="size-3.5" />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
