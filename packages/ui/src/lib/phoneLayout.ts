import * as engine from "@bindings/qterm/app";
import type { SplitNode } from "@/store/types";
import { readDevice, readDeviceJSON, writeDevice, writeDeviceJSON } from "./deviceStore";
import { isNarrow } from "./narrow";

// What a phone has open is its own. It starts out as it was left at the desk, and
// from then on is kept on the phone: saved with the engine, it would be what the
// window there comes back with. These stand in for the engine's calls of the same
// names (wailsjs/go/main/App.js).

const LAYOUT = "qterm.phone.layout.";
const SCOPE = "qterm.phone.scope";

export async function GetLayout(scope: string) {
  const own = isNarrow() ? readDeviceJSON<SplitNode | null>(LAYOUT + scope, null) : null;
  return own ?? engine.GetLayout(scope);
}

export async function SaveLayout(scope: string, layout: unknown): Promise<void> {
  if (isNarrow()) writeDeviceJSON(LAYOUT + scope, layout);
  else await engine.SaveLayout(scope, layout as never);
}

export async function SaveActiveScope(scope: string): Promise<void> {
  if (isNarrow()) writeDevice(SCOPE, scope);
  else await engine.SaveActiveScope(scope);
}

/** Where to start, when the phone has been somewhere itself. */
export const phoneScope = (): string | null => (isNarrow() ? readDevice(SCOPE) : null);
