import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { floatingRegistry } from "./floatingRegistry";

const FloatingAncestors = createContext<readonly string[]>([]);
const FloatingIdContext = createContext<string | null>(null);

/** True while any Popover, DropdownMenu or ContextMenu is open. */
export function hasOpenFloating(): boolean {
  return floatingRegistry.hasOpen();
}

/** Close every open Popover and DropdownMenu (e.g. when a Dialog or ContextMenu opens). */
export function dismissAllFloating(byDialog = false) {
  floatingRegistry.dismissAll(byDialog);
}

/** True when a closing surface must not restore focus to its trigger. */
export function useShouldSuppressCloseFocus(): () => boolean {
  const id = useContext(FloatingIdContext);
  return useCallback(
    () => floatingRegistry.hasOpen() || (id ? floatingRegistry.consumeClosedByDialog(id) : false),
    [id],
  );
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
    return floatingRegistry.addListener(id, (kept) => {
      if (kept.has(id) || !openRef.current) return;
      if (!controlled) setOwnOpen(false);
      onOpenChangeRef.current?.(false);
    });
  }, [id, controlled]);

  useEffect(() => {
    if (open) {
      floatingRegistry.markOpen(id);
      floatingRegistry.claim(ancestorsRef.current);
    } else {
      floatingRegistry.markClosed(id);
    }
    return () => {
      floatingRegistry.markClosed(id);
    };
  }, [id, open]);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (next) {
        floatingRegistry.markOpen(id);
        floatingRegistry.claim(ancestorsRef.current);
      } else {
        floatingRegistry.markClosed(id);
      }
      if (!controlled) setOwnOpen(next);
      onOpenChangeRef.current?.(next);
    },
    [id, controlled],
  );

  return {
    id,
    open,
    onOpenChange: handleOpenChange,
    ancestors,
    Provider: FloatingAncestors.Provider,
    IdProvider: FloatingIdContext.Provider,
  };
}

/**
 * Registers an uncontrolled ContextMenu so opening it closes any open Popover
 * or DropdownMenu and prevents closing surfaces from stealing its focus.
 */
export function useExclusiveContextMenu(onOpenChange: ((open: boolean) => void) | undefined) {
  const id = useId();
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => () => floatingRegistry.markClosed(id), [id]);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (next) {
        floatingRegistry.markOpen(id);
        floatingRegistry.claim([id]);
      } else {
        floatingRegistry.markClosed(id);
      }
      onOpenChangeRef.current?.(next);
    },
    [id],
  );

  return { id, onOpenChange: handleOpenChange, IdProvider: FloatingIdContext.Provider };
}
