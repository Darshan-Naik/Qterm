import { parseExtensionFaceIcon } from "./botFaceIcon";

/**
 * The face and colour a bot is saved with: an extension face keeps its own
 * colour, anything else wears its character's. The mascot set loads with the
 * face renderer, so it is pulled in only when a bot is saved.
 */
export async function resolveBotFace(
  icon: string | null,
  name: string,
  faceColor?: string
): Promise<{ icon: string; color?: string }> {
  if (icon && parseExtensionFaceIcon(icon)) return { icon, color: faceColor };
  const { mascotFor, mascotColor } = await import("./mascots");
  const type = mascotFor({ icon, name: name.trim() });
  return { icon: type, color: mascotColor(type) };
}
