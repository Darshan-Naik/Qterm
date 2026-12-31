import { useMemo } from "react";
import { useActiveExtensions } from "./store";
import type { ExtensionInfo } from "./types";

// Ways of drawing activity that extensions add (their `orbs`), beside the
// app's own orbs and loaders. Like a file icon theme, one is used once the
// user picks it, not for being installed.

export type ExtensionActivityStyle = {
  /** The pick, as it is saved: `extension:${id}`. */
  style: `extension:${string}`;
  label: string;
  extensionName: string;
};

export function listActivityStyles(extensions: ExtensionInfo[]): ExtensionActivityStyle[] {
  return extensions.flatMap((ext) => {
    const orbs = ext.contributes?.orbs;
    if (!orbs) return [];
    return [{ style: `extension:${ext.id}` as const, label: orbs.label || ext.name, extensionName: ext.name }];
  });
}

/** The ones on offer now: those of the extensions that are on. */
export function useExtensionActivityStyles(): ExtensionActivityStyle[] {
  const extensions = useActiveExtensions();
  return useMemo(() => listActivityStyles(extensions), [extensions]);
}
