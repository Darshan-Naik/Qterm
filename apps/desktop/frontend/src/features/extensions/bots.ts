import type { ExtensionBotFace, ExtensionInfo } from "./types";
import { getAssetBase } from "./store";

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
  if (!url || !file) return "";
  const path = `${url}/ext/${encodeURIComponent(extensionId)}/${file.replace(/^\//, "")}`;
  return token ? `${path}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}` : path;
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
