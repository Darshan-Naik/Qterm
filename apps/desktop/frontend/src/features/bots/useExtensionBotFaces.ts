import { useAppExtensions } from "@/features/extensions/store";
import { listExtensionBotFaces } from "@/features/extensions/bots";
import type { ExtensionBotFace, ExtensionInfo } from "@/features/extensions/types";
import { extensionFaceIcon } from "./botFaceIcon";

export type ExtensionFace = ExtensionBotFace & { extensionId: string; icon: string };
type Looks = {
  poses: Record<string, Record<string, unknown>>;
  moods: Record<string, Record<string, unknown>>;
};
type Derived = { faces: ExtensionFace[]; looks: Looks };

// Derived once per extension list, shared by every face on screen.
let cacheFor: ExtensionInfo[] | null = null;
let cached: Derived = { faces: [], looks: { poses: {}, moods: {} } };

function derive(extensions: ExtensionInfo[]): Derived {
  if (extensions === cacheFor) return cached;
  const faces = listExtensionBotFaces(extensions).map((face) => ({
    ...face,
    icon: extensionFaceIcon(face.extensionId, face.id),
  }));
  const looks: Looks = { poses: {}, moods: {} };
  for (const ext of extensions) {
    if (!ext.enabled) continue;
    // Later extensions win where two restyle the same pose or mood.
    Object.assign(looks.poses, ext.contributes?.bots?.poses);
    Object.assign(looks.moods, ext.contributes?.bots?.moods);
  }
  cacheFor = extensions;
  cached = { faces, looks };
  return cached;
}

/** Faces contributed by enabled extensions, plus their restyles of the built-in ones. */
export function useExtensionBotFaces(): Derived {
  return derive(useAppExtensions());
}
