import { useActiveExtensions, useAssetBase } from "@/features/extensions/store";
import { resolveOrbImage } from "@/features/extensions/bots";
import type { ExtensionInfo } from "@/features/extensions/types";

let cacheFor: { extensions: ExtensionInfo[]; base: unknown } | null = null;
let cached = new Map<string, string | null>();

/**
 * The image an enabled extension draws in place of the orb for `state`, or
 * null. Resolved once per extension list for every orb on screen.
 */
export function useExtensionOrbImage(state: string): string | null {
  const extensions = useActiveExtensions();
  const base = useAssetBase();
  if (!cacheFor || cacheFor.extensions !== extensions || cacheFor.base !== base) {
    cacheFor = { extensions, base };
    cached = new Map();
  }
  if (!extensions.length) return null;
  let image = cached.get(state);
  if (image === undefined) {
    image = resolveOrbImage(extensions, state) || null;
    cached.set(state, image);
  }
  return image;
}
