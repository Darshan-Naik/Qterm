import { Bell, Check, CircleAlert, Hand, ShieldAlert, type LucideIcon } from "lucide-react";
import { KIND_COLOR } from "./notchView";
import type { AlertKind } from "./types";

const GLYPH: Record<AlertKind, LucideIcon> = {
  approval: ShieldAlert,
  input: Hand,
  done: Check,
  info: Bell,
  error: CircleAlert,
};

/** What an alert is about, at a glance. */
export function NotchAlertGlyph({ kind }: { kind: AlertKind }) {
  const Glyph = GLYPH[kind];
  return <Glyph className="size-3.5 shrink-0" style={{ color: KIND_COLOR[kind] }} />;
}
