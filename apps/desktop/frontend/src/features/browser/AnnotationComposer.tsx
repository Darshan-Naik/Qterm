import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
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
    <div className="shrink-0 border-t border-border/40 px-2 py-1.5">
      <div className="mb-1 truncate font-mono text-[10.5px] text-muted-foreground" title={element.selector}>
        {element.label}
        {element.text ? <span className="font-sans"> · {element.text}</span> : null}
      </div>
      <textarea
        ref={ref}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        onKeyDown={(e) => {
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
        className="block w-full resize-none rounded-md border border-border/50 bg-background/70 px-2 py-1 text-[12px] outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring"
      />
      <div className="mt-1 flex justify-end gap-1">
        <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" size="sm" className="h-6 px-2 text-[11px]" disabled={!comment.trim()} onClick={save}>
          Add comment
        </Button>
      </div>
    </div>
  );
}
