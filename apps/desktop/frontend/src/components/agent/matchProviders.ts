type Named = { id: string; name: string; description?: string };

/** With this many agents a list is searched rather than read. */
export const SEARCH_FROM = 7;

/** Agents matching every word typed: by name first, then by what they are. */
export function matchProviders<T extends Named>(list: readonly T[], query: string): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...list];
  const within = (text: string) => words.every((w) => text.includes(w));
  const byName: T[] = [];
  const byRest: T[] = [];
  for (const p of list) {
    const name = `${p.name} ${p.id}`.toLowerCase();
    if (within(name)) byName.push(p);
    else if (within(`${name} ${p.description ?? ""}`.toLowerCase())) byRest.push(p);
  }
  return [...byName, ...byRest];
}
