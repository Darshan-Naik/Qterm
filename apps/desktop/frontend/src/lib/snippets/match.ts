import { eventMatchesChord } from "@/lib/shortcuts";
import { focusedProjectId } from "./focus";
import { snippetApplies } from "./scope";
import type { Snippet } from "./types";

/** First snippet whose optional hotkey matches this keydown, in the focused project. */
export function matchSnippetChord(e: KeyboardEvent, snippets: Snippet[]): Snippet | null {
  let projectId: string | null | undefined;
  for (const snippet of snippets) {
    if (!snippet.chord || !eventMatchesChord(e, snippet.chord)) continue;
    if (snippet.projectId) {
      if (projectId === undefined) projectId = focusedProjectId();
      if (!snippetApplies(snippet, projectId)) continue;
    }
    return snippet;
  }
  return null;
}
