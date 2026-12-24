import { useCallback, useRef, useSyncExternalStore } from "react";
import { selectOnce, type Selection } from "./selection";

type ReadableStore<S> = { get: () => S; subscribe: (listener: () => void) => () => void };

/** A hook over a store: `useX((s) => s.part)`, re-rendering only when that part changes. */
export function createUseStore<S>(store: ReadableStore<S>) {
  const subscribe = (onChange: () => void) => store.subscribe(onChange);
  return function useStoreValue<T>(select: (state: S) => T, isEqual?: (a: T, b: T) => boolean): T {
    const last = useRef<Selection<S, T> | null>(null);
    const read = useCallback(() => {
      last.current = selectOnce(last.current, store.get(), select, isEqual);
      return last.current.value;
    }, [select, isEqual]);
    return useSyncExternalStore(subscribe, read, read);
  };
}
