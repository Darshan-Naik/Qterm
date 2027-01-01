import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { stemEnd } from "./treeModel";

/** Inline name field for renaming or creating a tree entry. Enter commits, Esc cancels. */
export function RenameInput({
  initialValue,
  selectStem = false,
  placeholder,
  onCommit,
  onCancel,
}: {
  initialValue: string;
  selectStem?: boolean;
  placeholder?: string;
  onCommit: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const ref = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);
  const readyRef = useRef(false);

  useEffect(() => {
    // Wait a frame so a closing context or dropdown menu cannot steal focus and abort the edit.
    const frame = requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      if (selectStem) el.setSelectionRange(0, stemEnd(initialValue));
      else el.select();
      readyRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [initialValue, selectStem]);

  const finish = (commit: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    const next = value.trim();
    if (commit && next && next !== initialValue) onCommit(next);
    else onCancel();
  };

  return (
    <input
      ref={ref}
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
        }
      }}
      onBlur={() => {
        if (readyRef.current) finish(true);
      }}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "h-5 min-w-0 flex-1 rounded-sm border border-primary/60 bg-background px-1 text-xs outline-none",
        "placeholder:text-muted-foreground/70",
      )}
    />
  );
}
