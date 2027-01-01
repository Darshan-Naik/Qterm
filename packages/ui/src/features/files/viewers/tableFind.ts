// Finding text in a table: in all its rows, of which only those on screen are
// on the page. Pure, so it can be tested.

export type TableCell = { row: number; col: number };

/** Past this many, more matches help nobody. */
export const MAX_TABLE_MATCHES = 2000;

export function findInTable(
  rows: readonly (readonly string[])[],
  query: string,
  matchCase: boolean,
): { matches: TableCell[]; capped: boolean } {
  const matches: TableCell[] = [];
  const fold = (text: string) => (matchCase ? text : text.toLowerCase());
  const needle = fold(query.trim());
  if (!needle) return { matches, capped: false };
  for (let row = 0; row < rows.length; row++) {
    for (let col = 0; col < rows[row].length; col++) {
      if (!fold(rows[row][col]).includes(needle)) continue;
      if (matches.length >= MAX_TABLE_MATCHES) return { matches, capped: true };
      matches.push({ row, col });
    }
  }
  return { matches, capped: false };
}
