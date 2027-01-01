import { useCallback, useMemo, useState } from "react";
import type { PromptBoxField } from "./PromptInput";
import { readTrigger, type Trigger } from "./promptMatch";

export type PromptTyping = {
  caret: number;
  /** Call from the box's onChange and onSelect, so the menu follows the caret. */
  track: (field: PromptBoxField) => void;
  /** What is being named at the caret. */
  trigger: Trigger | null;
};

/** What is being named at the caret of a prompt box, which says what its menu has to load. */
export function usePromptTyping(value: string, enabled = true): PromptTyping {
  // With the text the caret was last seen in: one put in the box whole (a
  // recalled message, a stashed one) isn't being typed, wherever the caret was.
  const [{ caret, seen }, setTracked] = useState({ caret: 0, seen: "" });
  const track = useCallback(
    (field: PromptBoxField) =>
      setTracked((was) =>
        was.caret === field.selectionStart && was.seen === field.value
          ? was
          : { caret: field.selectionStart, seen: field.value }
      ),
    []
  );
  const before = enabled && seen === value ? value.slice(0, caret) : "";
  const trigger = useMemo(() => readTrigger(before), [before]);
  return { caret, track, trigger };
}
