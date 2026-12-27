import type { DiffFile } from "./parseDiff";

// A fingerprint of one file's diff. A file stays "viewed" only while its diff
// is the one that was looked at: change it and the tick clears. A file object
// never changes, so its fingerprint is worked out once.
const known = new WeakMap<DiffFile, string>();

export function diffSignature(file: DiffFile): string {
  let signature = known.get(file);
  if (signature === undefined) {
    signature = fingerprint(file);
    known.set(file, signature);
  }
  return signature;
}

function fingerprint(file: DiffFile): string {
  let hash = 2166136261;
  for (const line of file.lines) {
    const text = `${line.kind[0]}${line.text}\n`;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  }
  return `${file.lines.length}:${(hash >>> 0).toString(36)}`;
}
