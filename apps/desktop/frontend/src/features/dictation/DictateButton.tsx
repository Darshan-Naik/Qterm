import type { RefObject } from "react";
import { Mic } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { cn } from "@/lib/utils";
import { toggleDictation, useDictatingInto } from "./dictation";

/** Types what is said into a box. Lit while it listens for this one. */
export function DictateButton({
  inputRef,
  disabled,
  className,
}: {
  inputRef: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  disabled?: boolean;
  className?: string;
}) {
  const dictating = useDictatingInto(inputRef);
  const shortcut = useShortcutLabel("toggleDictation");
  const label = dictating ? "Stop dictating" : "Dictate";
  return (
    <WithTooltip label={label} shortcut={shortcut} side="top">
      <button
        type="button"
        disabled={disabled}
        aria-label={label}
        aria-pressed={dictating}
        // Pressing it keeps the caret where the words should go.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void toggleDictation(inputRef.current)}
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-accent disabled:opacity-40",
          dictating
            ? "text-[color:var(--color-status-waiting)]"
            : "text-muted-foreground hover:text-accent-foreground",
          className
        )}
      >
        <Mic className="size-4" />
      </button>
    </WithTooltip>
  );
}
