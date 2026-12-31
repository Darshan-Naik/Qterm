import { useCallback, useState } from "react";
import { useChatTimeline } from "./chatTimelineContext";

/**
 * Whether something in the conversation is open, as the user left it: a row that
 * scrolls far enough away is taken off the page, and comes back as it was.
 */
export function useKeptOpen(id: string, initial = false): [boolean, (next: boolean | ((was: boolean) => boolean)) => void] {
  const { kept } = useChatTimeline();
  const [open, setOpen] = useState(() => kept?.get(id) ?? initial);
  const set = useCallback(
    (next: boolean | ((was: boolean) => boolean)) =>
      setOpen((was) => {
        const now = typeof next === "function" ? next(was) : next;
        kept?.set(id, now);
        return now;
      }),
    [kept, id]
  );
  return [open, set];
}
