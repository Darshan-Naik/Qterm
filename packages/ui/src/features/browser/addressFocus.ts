import { useEffect, useSyncExternalStore, type RefObject } from "react";

// Asking for the caret in a tab's address bar, from wherever a tab is opened:
// the tab may not have mounted yet, and takes focus once it is shown.

type FocusRequest = { seq: number; tabId?: string };

let asked: FocusRequest = { seq: 0 };
let given = 0;
const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function focusAddress(tabId?: string) {
  asked = { seq: asked.seq + 1, tabId };
  for (const fn of listeners) fn();
}

export function useAddressFocus(
  input: RefObject<HTMLInputElement | null>,
  tabId?: string,
  enabled = true
) {
  const wanted = useSyncExternalStore(subscribe, () => asked);
  useEffect(() => {
    if (!enabled || wanted.seq === given) return;
    if (wanted.tabId && tabId && wanted.tabId !== tabId) return;
    given = wanted.seq;
    input.current?.focus();
    input.current?.select();
  }, [wanted, input, tabId, enabled]);
}
