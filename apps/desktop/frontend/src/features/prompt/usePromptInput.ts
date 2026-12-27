import { useMemo, useRef, type RefObject } from "react";
import type { PromptInputHandle } from "./PromptInput";

/**
 * A prompt box's ref, and one to its element, for what works with elements
 * rather than a prompt box (dictation).
 */
export function usePromptInput(): {
  inputRef: RefObject<PromptInputHandle | null>;
  elementRef: RefObject<HTMLElement | null>;
} {
  const inputRef = useRef<PromptInputHandle>(null);
  const elementRef = useMemo(
    () => ({
      get current() {
        return inputRef.current?.element ?? null;
      },
      set current(_) {},
    }),
    []
  );
  return { inputRef, elementRef };
}
