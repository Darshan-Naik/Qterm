/** What a read handed back: the file's lines with their numbers, and what was cut off it. */
export type ReadLines = { numbers: number[]; code: string; note: string };

// Each line comes with its number in front.
const NUMBERED = /^\s*(\d+)(?:\t|→)(.*)$/;
const CUT_NOTE = /^… \(\d+ more characters\)$/;

/**
 * A file as a read returned it, or null when it isn't one: an image's
 * description, or a file with a notice added to it, shows as it came.
 */
export function parseReadResult(result: string): ReadLines | null {
  const lines = result.replace(/\n$/, "").split("\n");
  const note = lines.length > 1 && CUT_NOTE.test(lines[lines.length - 1]) ? lines.pop()! : "";
  const numbers: number[] = [];
  const text: string[] = [];
  for (const line of lines) {
    const m = NUMBERED.exec(line);
    if (!m) return null;
    numbers.push(Number(m[1]));
    text.push(m[2]);
  }
  return { numbers, code: text.join("\n"), note };
}
