import type { ChatItem } from "./types.ts";

const plain = (text: string) =>
  text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** The latest message with this piece of text in it, as a search result shows it: on one line, cut with "…". */
export function messageSaying(items: readonly ChatItem[], snippet: string): ChatItem | null {
  const said = plain(snippet.replace(/^…|…$/g, ""));
  if (!said) return null;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if ((it.kind === "user" || it.kind === "assistant") && plain(it.text || "").includes(said)) return it;
  }
  return null;
}
