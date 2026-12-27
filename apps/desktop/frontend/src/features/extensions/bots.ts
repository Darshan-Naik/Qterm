import type { ExtensionBotFace, ExtensionInfo } from "./types";
import { getAssetBase } from "./store";
import { extensionAssetUrl } from "./themeTokens";

/** A face with the extension it comes from, at the revision its images are read at. */
type OwnedFace = ExtensionBotFace & { extensionId: string; rev?: number };

export function listExtensionBotFaces(extensions: ExtensionInfo[]): OwnedFace[] {
  const out: OwnedFace[] = [];
  for (const ext of extensions) {
    for (const face of ext.contributes?.bots?.faces || []) {
      out.push({ ...face, extensionId: ext.id, rev: ext.rev });
    }
  }
  return out;
}

export function extensionAssetURL(extensionId: string, file: string, rev?: number): string {
  const { url, token } = getAssetBase();
  if (!file) return "";
  return extensionAssetUrl(url, token, extensionId, file, rev);
}

export function resolveBotFaceImage(
  face: OwnedFace,
  mood?: string,
): string {
  const stateFile = mood && face.states?.[mood] ? face.states[mood] : face.image;
  return extensionAssetURL(face.extensionId, stateFile, face.rev);
}

export function resolveOrbImage(extensions: ExtensionInfo[], state: string): string | null {
  for (const ext of extensions) {
    const file = ext.contributes?.orbs?.states?.[state];
    if (file) return extensionAssetURL(ext.id, file, ext.rev);
  }
  return null;
}
