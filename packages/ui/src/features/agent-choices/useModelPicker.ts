import { useCallback, useMemo, useState, type RefObject } from "react";
import type { PromptBoxField } from "@/features/prompt/PromptInput";

/** What opens a picker from outside it. */
export type PickerControl = {
  /** What it opens searching for; null while it is closed. */
  search: string | null;
  setSearch: (search: string | null) => void;
  /** Where the user was typing, to go back to. */
  inputRef?: RefObject<PromptBoxField | null>;
};

/**
 * For a prompt box with a picker beside it: "/model" typed in the box opens the
 * picker (`show` is its menu's onPickModel), and closing that goes back to the text.
 */
export function useModelPicker(inputRef?: RefObject<PromptBoxField | null>): {
  show: (search?: string) => void;
  control: PickerControl;
} {
  const [search, setSearch] = useState<string | null>(null);
  const show = useCallback((query = "") => setSearch(query), []);
  const control = useMemo(() => ({ search, setSearch, inputRef }), [search, inputRef]);
  return { show, control };
}
