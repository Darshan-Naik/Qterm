import type { ProviderStatusTone } from "@/lib/providers";

/** Dot colour for a provider's status. */
export function statusDotClass(tone: ProviderStatusTone): string {
  if (tone === "connected") return "bg-status-success";
  if (tone === "installed") return "bg-muted-foreground/60";
  return "bg-status-waiting";
}

/** Text colour for a provider's status line. */
export function statusTextClass(tone: ProviderStatusTone): string {
  if (tone === "connected") return "text-status-success";
  if (tone === "installed") return "text-muted-foreground";
  return "text-status-waiting";
}
