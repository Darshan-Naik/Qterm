import { parseTaskMessage, parseTaskReport } from "../chat/delegation/taskMessages.ts";
import { parseReviewNotes, withoutNoteMentions } from "../review/noteText.ts";
import { parsePullRequests, parseReferences, replaceSpans } from "./references.ts";

/**
 * A message as a person would say it: without the ids in its tags or the
 * comments that travelled with it. For a name, a row or a preview. Go has the
 * same for the names it gives (internal/prompttext).
 */
export function readablePrompt(text: string): string {
  const report = parseTaskReport(text);
  if (report) return `Task ${report.what}: ${report.title}`;
  const { message, notes } = parseReviewNotes(parseTaskMessage(text)?.body ?? text);
  const typed = notes.length > 0 ? withoutNoteMentions(message) : message;
  const named = replaceSpans(typed, parseReferences(typed), (tag) => `@${tag.slug}`);
  const words = replaceSpans(named, parsePullRequests(named), (pr) => `#${pr.number}`).trim();
  if (words || notes.length === 0) return words;
  return notes.length === 1 ? `Review comment: ${notes[0].text.split("\n")[0]}` : `${notes.length} review comments`;
}
