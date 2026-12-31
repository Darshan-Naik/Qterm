import { useEffect, useSyncExternalStore, type RefObject } from "react";

// Asking for the caret in the address bar, from wherever a tab is opened: the
// panel may not be there yet, and takes it once it is.

let asked = 0;
let given = 0;
const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function focusAddress() {
  asked += 1;
  for (const fn of listeners) fn();
}

export function useAddressFocus(input: RefObject<HTMLInputElement | null>) {
  const wanted = useSyncExternalStore(subscribe, () => asked);
  useEffect(() => {
    if (wanted === given) return;
    given = wanted;
    input.current?.focus();
    input.current?.select();
  }, [wanted, input]);
}
