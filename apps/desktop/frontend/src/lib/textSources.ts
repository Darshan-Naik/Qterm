import {
  BotMemoryRead,
  BotMemoryWrite,
  ListBots,
  MemoryRead,
  MemoryWrite,
  SaveBotSoul,
} from "../../wailsjs/go/main/App";
import { errorMessage } from "./errorMessage";
import type { DocIo, DocRead, DocWrite } from "./textDocument";

// Text kept outside the file tree that the user edits in place, each of which an
// agent may be writing too.

type Written = { ok: boolean; version?: string; reason?: string; error?: string };

const asRead = async (read: Promise<{ text: string; version: string }>): Promise<DocRead> => {
  try {
    const { text, version } = await read;
    return { kind: "text", text, version };
  } catch (e) {
    return { kind: "unreadable", error: errorMessage(e, "It can’t be read.") };
  }
};

const asWrite = async (write: Promise<Written>): Promise<DocWrite> => {
  const { ok, version = "", reason, error } = await write;
  if (ok) return { ok, version };
  return {
    ok: false,
    error: error || "Could not save",
    reason: reason === "changed" || reason === "missing" ? reason : undefined,
  };
};

export const agentMemoryIo = (adapterId: string): DocIo => ({
  read: () => asRead(MemoryRead(adapterId)),
  write: (text, expected) => asWrite(MemoryWrite(adapterId, text, expected)),
});

export const botMemoryIo = (botId: string): DocIo => ({
  read: () => asRead(BotMemoryRead(botId)),
  write: (text, expected) => asWrite(BotMemoryWrite(botId, text, expected)),
});

/** A soul is its own version, read from the app each time: the list on screen may be a moment behind. */
export const botSoulIo = (botId: string): DocIo => ({
  read: () =>
    asRead(
      ListBots().then((bots) => {
        const bot = bots?.find((b) => b.id === botId);
        if (!bot) throw new Error("That bot no longer exists.");
        const soul = bot.soul ?? "";
        return { text: soul, version: soul };
      })
    ),
  write: (soul, expected) => asWrite(SaveBotSoul(botId, soul, expected)),
});
