import { keptDocument } from "./keptDocuments.ts";
import { isDirty } from "./textDocument.ts";
import { applyUnsaved } from "./unsavedWork.ts";

// The texts of a bot that are edited in its panel, by the key their drafts go under.

export const botSoulKey = (botId: string): string => `bot-soul:${botId}`;
export const botMemoryKey = (botId: string): string => `bot-memory:${botId}`;

/** Whether text typed there earlier is still waiting, so its editor opens on it. */
export function hasBotDraft(key: string): boolean {
  const doc = keptDocument(key);
  return doc !== null && isDirty(doc.getSnapshot());
}

/** A deleted bot's drafts have nowhere left to go. */
export async function dropBotDrafts(botId: string): Promise<void> {
  await applyUnsaved([botSoulKey(botId), botMemoryKey(botId)], "discard");
}
