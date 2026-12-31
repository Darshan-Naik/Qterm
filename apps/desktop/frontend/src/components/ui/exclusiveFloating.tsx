import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";

type Listener = (kept: ReadonlySet<string>) => void;

const listeners = new Set<Listener>();
const FloatingAncestors = createContext<readonly string[]>([]);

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
    if (open) claim(ancestorsRef.current);
  }, [open]);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (next) claim(ancestorsRef.current);
      if (!controlled) setOwnOpen(next);
      onOpenChangeRef.current?.(next);
    },
    [controlled],
  );

  return { open, onOpenChange: handleOpenChange, ancestors, Provider: FloatingAncestors.Provider };
}
