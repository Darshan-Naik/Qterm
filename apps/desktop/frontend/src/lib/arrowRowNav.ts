import type { KeyboardEvent } from "react";

/**
 * Up and Down through a column of rows, for a container whose rows are each a
 * Tab stop already: the arrows move the same focus one row at a time, Home and
 * End go to the ends. What was taken out of the Tab order (a row's own icons)
 * is skipped here too. From a text field only Down leaves, to the first row
 * after it; the other keys are the field's own.
 */
const ROWS = "button, a[href], input, [tabindex]";

function rowsIn(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(ROWS)].filter(
    // No box: folded away, or on its way out.
    (el) => el.tabIndex >= 0 && !el.hasAttribute("disabled") && el.getClientRects().length > 0,
  );
}

export function onArrowRowNav(event: KeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const { key } = event;
  if (key !== "ArrowDown" && key !== "ArrowUp" && key !== "Home" && key !== "End") return;
  const from = event.target as HTMLElement;
  const typing = from.tagName === "INPUT" || from.tagName === "TEXTAREA" || from.isContentEditable;
  if (typing && key !== "ArrowDown") return;
  // A menu or a dialog opened from a row handles its own keys.
  if (from.closest('[role="menu"], [role="dialog"], [role="listbox"]')) return;
  const rows = rowsIn(event.currentTarget);
  const at = rows.indexOf(from);
  if (at === -1) return;
  const next = key === "Home" ? rows[0] : key === "End" ? rows[rows.length - 1] : rows[at + (key === "ArrowDown" ? 1 : -1)];
  if (!next || next === from) return;
  event.preventDefault();
  next.focus();
  next.scrollIntoView({ block: "nearest" });
}
