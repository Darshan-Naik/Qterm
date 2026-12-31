import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";

type Listener = (kept: ReadonlySet<string>) => void;

const listeners = new Set<Listener>();
const openIds = new Set<string>();
const FloatingAncestors = createContext<readonly string[]>([]);

/** True while any Popover or DropdownMenu is open (used to stop a closing animation from stealing focus). */
export function hasOpenFloating(): boolean {
  return openIds.size > 0;
}

function claim(ancestors: readonly string[]) {
  const kept = new Set(ancestors);
  for (const listener of listeners) listener(kept);
}

/**
 * Coordinates all Popover and DropdownMenu surfaces so opening one closes any
 * previously open surface (while keeping ancestor surfaces alive when nested,
 * such as a menu inside BarOverflowMenu).
 */
export function useExclusiveFloating(
  controlledOpen: boolean | undefined,
  onOpenChange: ((open: boolean) => void) | undefined,
) {
  const id = useId();
  const parentAncestors = useContext(FloatingAncestors);
  const ancestors = [...parentAncestors, id];
  const ancestorsRef = useRef(ancestors);
  ancestorsRef.current = ancestors;

  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = controlledOpen !== undefined;
  const open = controlled ? controlledOpen : ownOpen;

  const openRef = useRef(open);
  openRef.current = open;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => {
    const listener: Listener = (kept) => {
      if (kept.has(id) || !openRef.current) return;
      if (!controlled) setOwnOpen(false);
      onOpenChangeRef.current?.(false);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [id, controlled]);

  useEffect(() => {
    if (open) {
      openIds.add(id);
      claim(ancestorsRef.current);
    } else {
      openIds.delete(id);
    }
    return () => {
      openIds.delete(id);
    };
  }, [id, open]);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (next) {
        openIds.add(id);
        claim(ancestorsRef.current);
      } else {
        openIds.delete(id);
      }
      if (!controlled) setOwnOpen(next);
      onOpenChangeRef.current?.(next);
    },
    [id, controlled],
  );

  return { open, onOpenChange: handleOpenChange, ancestors, Provider: FloatingAncestors.Provider };
}
