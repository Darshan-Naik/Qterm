import type { Ref } from "react";
import { cn } from "@/lib/utils";

type NewChatBranchFieldProps = {
  ref: Ref<HTMLInputElement>;
  value: string;
  /** Emptied, it follows the prompt again: null. */
  onChange: (branch: string | null) => void;
  /** Back to the prompt. */
  onDone: () => void;
  invalid: boolean;
  className?: string;
};

/** The branch a new worktree gets: named after the prompt as it is written, until typed over. */
export function NewChatBranchField({ ref, value, onChange, onDone, invalid, className }: NewChatBranchFieldProps) {
  return (
    <input
      ref={ref}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value || null)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== "Escape") return;
        e.preventDefault();
        onDone();
      }}
      placeholder="Branch from prompt"
      aria-label="Worktree branch name"
      aria-invalid={invalid}
      title="Branch name"
      spellCheck={false}
      className={cn(
        "h-7 w-48 max-w-full rounded-md border border-border/60 bg-transparent px-2 font-mono text-xs text-foreground outline-none placeholder:font-sans placeholder:text-muted-foreground/70 focus-ring",
        invalid && "border-destructive",
        className
      )}
    />
  );
}
