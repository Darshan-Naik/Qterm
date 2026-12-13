/**
 * A bot's `icon` names its face: a built-in character's type name, or an
 * extension's face as `ext:<extensionId>/<faceId>`.
 */
const EXT_PREFIX = "ext:";

export function extensionFaceIcon(extensionId: string, faceId: string): string {
  return `${EXT_PREFIX}${extensionId}/${faceId}`;
}

export function parseExtensionFaceIcon(
  icon: string | undefined | null
): { extensionId: string; faceId: string } | null {
  if (!icon?.startsWith(EXT_PREFIX)) return null;
  const [extensionId, faceId] = icon.slice(EXT_PREFIX.length).split("/");
  return extensionId && faceId ? { extensionId, faceId } : null;
}
