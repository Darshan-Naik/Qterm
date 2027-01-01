import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { BrowserNoteElement } from "./types";

type AnnotationComposerProps = {
  element: BrowserNoteElement;
  onSave: (comment: string) => void;
  onCancel: () => void;
};

/** The note for the element just picked on the page. */
export function AnnotationComposer({ element, onSave, onCancel }: AnnotationComposerProps) {
  const [comment, setComment] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  const save = () => {
    if (comment.trim()) onSave(comment.trim());
  };
  return (
    <div className="flex shrink-0 flex-col gap-1.5 border-b border-border/60 px-2 py-2">
      <div className="truncate font-mono text-meta text-muted-foreground" title={element.selector}>
        {element.label}
        {element.text ? <span className="font-sans"> · {element.text}</span> : null}
      </div>
      <Textarea
        ref={ref}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            save();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
        rows={2}
        placeholder="What should change here?"
        aria-label="Comment"
        className="min-h-0 resize-none"
      />
      <div className="flex justify-end gap-1">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" disabled={!comment.trim()} onClick={save}>
          Add comment
        </Button>
      </div>
    </div>
  );
}
