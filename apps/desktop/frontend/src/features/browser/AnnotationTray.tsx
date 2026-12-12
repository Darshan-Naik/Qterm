import { MessageSquare, X } from "lucide-react";
import type { BrowserNote } from "./types";

type AnnotationTrayProps = {
  notes: BrowserNote[];
  onRemove: (noteId: string) => void;
  onClear: () => void;
};

/** The comments left on this tab; agents read the same list. */
export function AnnotationTray({ notes, onRemove, onClear }: AnnotationTrayProps) {
  if (notes.length === 0) return null;
  return (
    <div className="max-h-36 shrink-0 overflow-y-auto border-t border-border/40 px-2 py-1">
      <div className="flex items-center gap-1.5 py-0.5 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
        <MessageSquare className="size-3" />
        <span className="flex-1">Comments</span>
        <button type="button" className="normal-case tracking-normal hover:text-foreground" onClick={onClear}>
          Clear
        </button>
      </div>
      <ul className="space-y-0.5">
        {notes.map((note) => (
          <li key={note.id} className="group flex items-start gap-1.5 rounded-md px-1 py-0.5 hover:bg-accent/40">
            <div className="min-w-0 flex-1">
              <div className="text-[12px] leading-snug">{note.comment}</div>
              <div className="truncate font-mono text-[10.5px] text-muted-foreground" title={note.element.selector}>
                {note.element.label}
              </div>
            </div>
            <button
              type="button"
              aria-label="Remove comment"
              className="mt-0.5 shrink-0 rounded p-0.5 opacity-0 hover:bg-background group-hover:opacity-70"
              onClick={() => onRemove(note.id)}
            >
              <X className="size-3" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
