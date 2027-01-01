import type { KeyboardEvent } from "react";

/**
 * For a field inside a menu: keeps its keys from the menu, which would take
 * them for typing ahead. Escape still goes through, as it closes the menu.
 */
export function keepKeysInField(event: KeyboardEvent) {
  if (event.key !== "Escape") event.stopPropagation();
}
