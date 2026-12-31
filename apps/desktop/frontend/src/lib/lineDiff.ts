/** Past this many line pairs, a changed middle reads as all gone, then all new. */
const MAX_PAIRS = 1_000_000;

const linesOf = (text: string): string[] => (text ? text.replace(/\n$/, "").split("\n") : []);

/**
 * What becomes of each line when one text replaces another, as the rows of a
 * diff (" kept", "-gone", "+new"): what is left alone isn't counted as changed.
 */
export function lineDiff(oldText: string, newText: string): string[] {
  const before = linesOf(oldText);
  const after = linesOf(newText);
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  const gone = before.slice(head, before.length - tail);
  const come = after.slice(head, after.length - tail);
  const out = before.slice(0, head).map((l) => ` ${l}`);
  if (gone.length * come.length > MAX_PAIRS) {
    for (const l of gone) out.push(`-${l}`);
    for (const l of come) out.push(`+${l}`);
  } else {
    // shared[i][j]: the most lines gone[i..] and come[j..] have in common, in order.
    const width = come.length + 1;
    const shared = new Uint32Array((gone.length + 1) * width);
    for (let i = gone.length - 1; i >= 0; i--) {
      for (let j = come.length - 1; j >= 0; j--) {
        shared[i * width + j] =
          gone[i] === come[j]
            ? shared[(i + 1) * width + j + 1] + 1
            : Math.max(shared[(i + 1) * width + j], shared[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < gone.length || j < come.length) {
      if (i < gone.length && j < come.length && gone[i] === come[j]) {
        out.push(` ${gone[i++]}`);
        j++;
      } else if (i < gone.length && (j >= come.length || shared[(i + 1) * width + j] >= shared[i * width + j + 1])) {
        out.push(`-${gone[i++]}`);
      } else out.push(`+${come[j++]}`);
    }
  }
  for (const l of before.slice(before.length - tail)) out.push(` ${l}`);
  return out;
}
