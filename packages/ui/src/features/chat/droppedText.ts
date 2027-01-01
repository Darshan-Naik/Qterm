/**
 * What a drop of plain text or links comes to: files, when all it holds is where
 * they are; otherwise words for the message.
 */
export function readDroppedText(uriList: string, plain: string): { paths: string[] } | { text: string } | null {
  const lines = (uriList || plain)
    .split(/\r?\n/)
    .map((line) => line.trim())
    // A comment, in a list of links.
    .filter((line) => line && !(uriList && line.startsWith("#")));
  const paths = lines.flatMap((line) => {
    if (/^file:\/\//i.test(line)) {
      const path = line.replace(/^file:\/\//i, "");
      try {
        return [decodeURIComponent(path)];
      } catch {
        return [path];
      }
    }
    return /^\.{0,2}\/[^\s/]/.test(line) ? [line] : [];
  });
  if (paths.length > 0 && paths.length === lines.length) return { paths };
  const text = plain || lines.join("\n");
  return text.trim() ? { text } : null;
}
