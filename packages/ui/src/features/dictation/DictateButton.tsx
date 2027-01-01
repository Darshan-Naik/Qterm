import type { RefObject } from "react";
import { Mic } from "lucide-react";
import { withKeys } from "@/components/ui/hint";
import { IconButton } from "@/components/ui/icon-button";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { isTouch } from "@/lib/narrow";
import { cn } from "@/lib/utils";
import { toggleDictation, useDictatingInto } from "./dictation";

/** Types what is said into a box. Lit while it listens for this one. */
export function DictateButton({
  inputRef,
  disabled,
  className,
}: {
  inputRef: RefObject<HTMLElement | null>;
  disabled?: boolean;
  className?: string;
}) {
  const dictating = useDictatingInto(inputRef);
  const shortcut = useShortcutLabel("toggleDictation");
  // It listens where the engine is, and a keyboard on the screen has a microphone of its own.
  if (isTouch()) return null;
  const label = dictating ? "Stop dictating" : "Dictate";
  return (
    <IconButton
      size="md"
      disabled={disabled}
      label={withKeys(label, shortcut)}
      aria-pressed={dictating}
      // Pressing it keeps the caret where the words should go.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => void toggleDictation(inputRef.current)}
      className={cn(
        dictating && "text-status-waiting hover:text-status-waiting",
        className
      )}
    >
      <Mic />
    </IconButton>
  );
}
