import { useMemo } from "react";
import { useActiveExtensions } from "./store";
import type { ExtensionInfo } from "./types";

// What app extensions add to the chat view: blocks they draw inside a reply,
// buttons in the composer, actions on a message, and a timeline of their own.

function chatPartsOf(extensions: ExtensionInfo[]) {
  const parts = extensions.flatMap((ext) => (ext.contributes?.chat ? [{ ext, chat: ext.contributes.chat }] : []));
  const own = parts.find((p) => p.chat.timeline);
  return {
    blocks: parts.flatMap(({ ext, chat }) => (chat.blocks ?? []).map((b) => ({ ...b, extensionId: ext.id }))),
    composerActions: parts.flatMap(({ ext, chat }) => (chat.composerActions ?? []).map((action) => ({ ext, action }))),
    messageActions: parts.flatMap(({ ext, chat }) => (chat.messageActions ?? []).map((action) => ({ ext, action }))),
    // The first one's; two can't both take the conversation's place.
    timeline: own?.chat.timeline ? { ...own.chat.timeline, title: own.chat.timeline.title || own.ext.name, extensionId: own.ext.id } : null,
  };
}

export type ExtensionChatParts = ReturnType<typeof chatPartsOf>;

// Worked out once per extension list, for every message on screen.
let cache: { extensions: ExtensionInfo[]; parts: ExtensionChatParts } | null = null;

export function useExtensionChatParts(): ExtensionChatParts {
  const extensions = useActiveExtensions();
  return useMemo(() => {
    if (cache?.extensions !== extensions) cache = { extensions, parts: chatPartsOf(extensions) };
    return cache.parts;
  }, [extensions]);
}
