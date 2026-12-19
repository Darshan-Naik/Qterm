import type { ExtensionBotFace, ExtensionInfo } from "./types";
import { getAssetBase } from "./store";
import { extensionAssetUrl } from "./themeTokens";

export function listExtensionBotFaces(extensions: ExtensionInfo[]): Array<ExtensionBotFace & { extensionId: string }> {
  const out: Array<ExtensionBotFace & { extensionId: string }> = [];
  for (const ext of extensions) {
    if (!ext.enabled) continue;
    for (const face of ext.contributes?.bots?.faces || []) {
      out.push({ ...face, extensionId: ext.id });
    }
  }
  return out;
}

export function extensionAssetURL(extensionId: string, file: string): string {
  const { url, token } = getAssetBase();
  if (!file) return "";
  return extensionAssetUrl(url, token, extensionId, file);
}

export function resolveBotFaceImage(
  face: ExtensionBotFace & { extensionId: string },
  mood?: string,
): string {
  const stateFile = mood && face.states?.[mood] ? face.states[mood] : face.image;
  return extensionAssetURL(face.extensionId, stateFile);
}

export function resolveOrbImage(extensions: ExtensionInfo[], state: string): string | null {
  for (const ext of extensions) {
    if (!ext.enabled) continue;
    const file = ext.contributes?.orbs?.states?.[state];
    if (file) return extensionAssetURL(ext.id, file);
  }
  return null;
}
