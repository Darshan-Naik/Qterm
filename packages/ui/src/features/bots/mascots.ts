import { botAvatarPalette, botAvatarPresets, botAvatarTypes, type BotAvatarType } from "bot-avatars";

/**
 * The built-in faces: eighteen small lit characters, each in its own colour.
 * A bot wears its character's colour, so shape and colour never disagree.
 * Only lazy chunks import this module: it pulls in the face renderer.
 */
export type BotMascot = { id: BotAvatarType; label: string; color: string };

export const BOT_MASCOTS: BotMascot[] = botAvatarTypes.map((type) => ({
  id: type,
  label: botAvatarPresets[type].label,
  color: botAvatarPalette[type],
}));

export function isMascot(id: string | undefined | null): id is BotAvatarType {
  return !!id && (botAvatarTypes as string[]).includes(id);
}

/**
 * The character for a bot: its saved one, or one picked by its name so it is
 * the same every time.
 */
export function mascotFor(bot: { icon?: string | null; name: string }): BotAvatarType {
  if (isMascot(bot.icon)) return bot.icon;
  let hash = 0;
  for (const char of bot.name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return botAvatarTypes[hash % botAvatarTypes.length];
}

export function mascotColor(type: BotAvatarType): string {
  return botAvatarPalette[type];
}
