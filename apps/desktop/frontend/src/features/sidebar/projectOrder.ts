export type DropPlace = "before" | "after";

/** Ids with `dragId` moved next to `targetId`. Unchanged when either is missing or they match. */
export function moveId(ids: readonly string[], dragId: string, targetId: string, place: DropPlace): string[] {
  if (dragId === targetId || !ids.includes(dragId) || !ids.includes(targetId)) return [...ids];
  const rest = ids.filter((id) => id !== dragId);
  const at = rest.indexOf(targetId) + (place === "after" ? 1 : 0);
  rest.splice(at, 0, dragId);
  return rest;
}

/** Which half of a row the pointer is over. */
export function dropPlace(pointerY: number, rowTop: number, rowHeight: number): DropPlace {
  return pointerY < rowTop + rowHeight / 2 ? "before" : "after";
}
