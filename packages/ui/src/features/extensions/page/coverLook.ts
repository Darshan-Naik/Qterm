/** What stands in for a screenshot: the name's first letter, on a colour of its own that stays the same. */
export function coverLook(name: string): { letter: string; hue: number } {
  let hue = 0;
  for (const ch of name) hue = (hue * 31 + (ch.codePointAt(0) ?? 0)) % 360;
  return { letter: [...name.trim()][0]?.toUpperCase() ?? "", hue };
}
