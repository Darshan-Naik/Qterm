import type { BarLabelSegment, ExtensionTone } from "./types";

// Reads what an extension asked a bar item to show. Pure, so it can be tested
// without a window.

/** Older names map onto the four tones the bar draws. */
export function toneOf(value: unknown): ExtensionTone | undefined {
  switch (value) {
    case "warning":
    case "warn":
      return "warning";
    case "error":
    case "critical":
      return "error";
    case "success":
    case "ok":
      return "success";
    case "running":
      return "running";
    default:
      return undefined;
  }
}

export function segmentsOf(value: unknown): BarLabelSegment[] {
  if (!Array.isArray(value)) return [];
  const out: BarLabelSegment[] = [];
  for (const raw of value) {
    const seg = (raw || {}) as { text?: unknown; tone?: unknown };
    const text = typeof seg.text === "string" ? seg.text : "";
    if (text) out.push({ text, tone: toneOf(seg.tone) });
  }
  return out;
}

export function badgeOf(params: Record<string, unknown>): string {
  const raw = params.badge ?? params.text ?? params.count;
  if (raw == null || raw === "" || raw === 0 || raw === false) return "";
  return String(raw).slice(0, 8);
}
