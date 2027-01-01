export type FloatingListener = (kept: ReadonlySet<string>, byDialog: boolean) => void;

export type FloatingRegistry = {
  addListener: (id: string, listener: FloatingListener) => () => void;
  markOpen: (id: string) => void;
  markClosed: (id: string) => void;
  claim: (ancestors: readonly string[], byDialog?: boolean) => void;
  dismissAll: (byDialog?: boolean) => void;
  hasOpen: () => boolean;
  consumeClosedByDialog: (id: string) => boolean;
};

/**
 * Coordinates Popover, DropdownMenu, ContextMenu and Dialog so at most one
 * floating chain is open and a closing surface never steals focus from a newly
 * opened surface or dialog.
 */
export function createFloatingRegistry(): FloatingRegistry {
  const listeners = new Map<string, FloatingListener>();
  const openIds = new Set<string>();
  const closedByDialog = new Set<string>();

  const claim = (ancestors: readonly string[], byDialog = false) => {
    const kept = new Set(ancestors);
    for (const id of [...openIds]) {
      if (kept.has(id)) continue;
      openIds.delete(id);
      if (byDialog) closedByDialog.add(id);
    }
    for (const [id, listener] of listeners) {
      if (!kept.has(id)) listener(kept, byDialog);
    }
  };

  return {
    addListener: (id, listener) => {
      listeners.set(id, listener);
      return () => {
        listeners.delete(id);
        openIds.delete(id);
        closedByDialog.delete(id);
      };
    },
    markOpen: (id) => {
      closedByDialog.delete(id);
      openIds.add(id);
    },
    markClosed: (id) => {
      openIds.delete(id);
    },
    claim,
    dismissAll: (byDialog = false) => claim([], byDialog),
    hasOpen: () => openIds.size > 0,
    consumeClosedByDialog: (id) => closedByDialog.delete(id),
  };
}

export const floatingRegistry = createFloatingRegistry();
