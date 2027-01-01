import type { ProviderUpdate } from "./types.ts";

const METHOD_LABEL: Record<string, string> = {
  native: "Native",
  "homebrew-cask": "Homebrew",
  "homebrew-formula": "Homebrew",
  npm: "npm",
  pnpm: "pnpm",
  bun: "bun",
  yarn: "Yarn",
  volta: "Volta",
  mise: "mise",
  manual: "Manual",
  missing: "Not installed",
};

export const CHANNEL_OPTIONS = [
  { value: "stable", label: "Stable", hint: "Releases that have been out for a while" },
  { value: "latest", label: "Latest", hint: "Every release as soon as it is out" },
];

export function methodLabel(method: string): string {
  return METHOD_LABEL[method] ?? method;
}

export function formatVersion(v?: string): string {
  if (!v) return "";
  return /^\d/.test(v) ? `v${v}` : v;
}

export function isBehind(p: ProviderUpdate): boolean {
  return p.status === "update-available" || p.status === "required-update";
}

export function isRunning(p: ProviderUpdate): boolean {
  return p.run.status === "running" || p.run.status === "queued";
}

/** Providers the app can update right now with one click. */
export function updatable(list: ProviderUpdate[]): ProviderUpdate[] {
  return list.filter(
    (p) => p.enabled && p.installed && p.canAutoUpdate && isBehind(p),
  );
}

/** Enabled providers first, then the order main gave. */
export function sortProviders(list: ProviderUpdate[]): ProviderUpdate[] {
  return [...list].sort((a, b) => Number(b.enabled) - Number(a.enabled));
}
