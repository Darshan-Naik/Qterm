import { UnderRow } from "@/features/diff/UnderRow";
import { ReviewNoteBox } from "./ReviewNoteBox";
import { ReviewNoteCard } from "./ReviewNoteCard";
import { noteLines, type ReviewNote, type ReviewNoteInput } from "./reviewNotes";

/** Rows a new note covers, or the note being rewritten. */
export type RowDraft = { start: number; end: number; noteId?: string };

type NewNote = Omit<ReviewNoteInput, "path" | "text">;

const BOX = "mx-3 my-1.5 max-w-3xl";

/** The notes that end on a row, and the one being written there. */
export function ReviewRowNotes({
  notes = [],
  writing,
  editingId,
  onEdit,
  onClose,
  onAdd,
  onSave,
  onRemove,
}: {
  notes?: readonly ReviewNote[];
  /** What a new note here is about. */
  writing: NewNote | null;
  editingId?: string;
  onEdit: (id: string) => void;
  onClose: () => void;
  onAdd: (note: NewNote & { text: string }) => void;
  onSave: (id: string, text: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <UnderRow>
      {notes.map((note) =>
        note.id === editingId ? (
          <ReviewNoteBox
            key={note.id}
            label={noteLines(note)}
            initial={note.text}
            className={BOX}
            onSave={(text) => {
              onSave(note.id, text);
              onClose();
            }}
            onCancel={onClose}
          />
        ) : (
          <ReviewNoteCard
            key={note.id}
            note={note}
            onEdit={() => onEdit(note.id)}
            onRemove={() => onRemove(note.id)}
          />
        )
      )}
      {writing ? (
        <ReviewNoteBox
          label={noteLines(writing)}
          className={BOX}
          onSave={(text) => {
            onAdd({ ...writing, text });
            onClose();
          }}
          onCancel={onClose}
        />
      ) : null}
    </UnderRow>
  );
}
