import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The box a review note is written in, or rewritten. */
export function ReviewNoteBox({
  label,
  initial = "",
  className,
  onSave,
  onCancel,
}: {
  label: string;
  initial?: string;
  className?: string;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const submit = () => {
    if (text.trim()) onSave(text.trim());
  };
  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-popover p-2.5 font-sans text-popover-foreground shadow-md",
        className,
      )}
      // Typing and clicks here are not for the diff underneath.
      onKeyDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span className="font-medium">{label}</span>
        <button
          type="button"
          aria-label="Cancel note"
          onClick={onCancel}
          className="flex size-4 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-3" />
        </button>
      </div>
      <textarea
        autoFocus
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder="Note for the agent"
        className="w-full resize-none rounded-md border border-border/70 bg-background px-2 py-1.5 text-[12px] leading-snug outline-none placeholder:text-muted-foreground/70 focus-visible:ring-1 focus-visible:ring-ring"
      />
      <div className="mt-1.5 flex justify-end gap-1.5">
        <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" size="sm" className="h-6 px-2.5 text-[11px]" disabled={!text.trim()} onClick={submit}>
          {initial ? "Save" : "Add note"}
        </Button>
      </div>
    </div>
  );
}
