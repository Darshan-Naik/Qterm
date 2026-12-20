import { Bell, Check, Hand, ShieldAlert } from "lucide-react";
import { alertAccent } from "./notchTokens";
import type { NotchAlertKind } from "./types";

/** The icon at the head of an alert, coloured by its kind. */
export function AlertGlyph({ kind }: { kind: NotchAlertKind }) {
  const style = { color: alertAccent(kind) };
  switch (kind) {
    case "approval":
    case "error":
      return <ShieldAlert className="size-3.5" style={style} />;
    case "input":
      return <Hand className="size-3.5" style={style} />;
    case "done":
      return <Check className="size-3.5" style={style} />;
    default:
      return <Bell className="size-3.5" style={style} />;
  }
}
