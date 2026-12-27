import { readablePrompt } from "../prompt/readable.ts";
import type { ChatItem } from "./types.ts";

const plain = (text: string) =>
  text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** The latest message with this piece of text in it, as a search result shows it: on one line, cut with "…". */
export function messageSaying(items: readonly ChatItem[], snippet: string): ChatItem | null {
  const said = plain(snippet.replace(/^…|…$/g, ""));
  if (!said) return null;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    // The user's as the index has it: with its tags as words (talkOf in app_session_index.go).
    const text = it.kind === "user" ? readablePrompt(it.text || "") : it.kind === "assistant" ? it.text || "" : "";
    if (plain(text).includes(said)) return it;
  }
  return null;
}
