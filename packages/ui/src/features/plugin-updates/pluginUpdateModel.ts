import type { PluginUpdate } from "./types.ts";

/** Updates the app can offer: a newer version it can name. */
export function updatablePlugins(infos: PluginUpdate[] | null | undefined): PluginUpdate[] {
  return (infos ?? []).filter((i) => i.updateAvailable && !!i.latestVersion);
}

/** The newer version on offer for one plugin row, if any. */
export function latestFor(infos: PluginUpdate[] | null | undefined, ref: string): string | undefined {
  const hit = updatablePlugins(infos).find((i) => i.ref === ref);
  return hit?.latestVersion;
}

export function autoUpdatedMessage(r: { displayName: string; plugins: string[] }): string {
  const n = r.plugins.length;
  return `Updated ${n} ${n === 1 ? "plugin" : "plugins"} for ${r.displayName}`;
}
