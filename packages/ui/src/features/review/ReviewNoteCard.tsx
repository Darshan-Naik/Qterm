import { Pencil, Trash2 } from "lucide-react";
import { noteLines, type ReviewNote } from "./reviewNotes";

const BUTTON =
  "flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-hover hover:text-foreground";

/** A note left on the diff. Without onEdit its lines are gone, and it can only be deleted. */
export function ReviewNoteCard({
  note,
  onEdit,
  onRemove,
}: {
  note: ReviewNote;
  onEdit?: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="group/note mx-3 my-1.5 flex max-w-3xl items-start gap-2 rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1.5 font-sans">
      <div className="min-w-0 flex-1">
        <p className="text-micro text-muted-foreground">{noteLines(note)}</p>
        <p className="whitespace-pre-wrap break-words text-xs text-foreground">{note.text}</p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover/note:opacity-100 pointer-coarse:opacity-100">
        {onEdit ? (
          <button type="button" aria-label="Edit note" title="Edit note" className={BUTTON} onClick={onEdit}>
            <Pencil className="size-3" />
          </button>
        ) : null}
        <button type="button" aria-label="Delete note" title="Delete note" className={BUTTON} onClick={onRemove}>
          <Trash2 className="size-3" />
        </button>
      </div>
    </div>
  );
}
