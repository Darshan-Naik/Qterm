import * as engine from "@bindings/qterm/app";
import type { SplitNode } from "@/store/types";
import { readDevice, readDeviceJSON, writeDevice, writeDeviceJSON } from "./deviceStore";
import { isNarrow, isTouch, NARROW_MAX_PX } from "./narrow";

// What a phone has open is its own. It starts out as it was left at the desk, and
// from then on is kept on the phone: saved with the engine, it would be what the
// window there comes back with. These stand in for the engine's calls of the same
// names (wailsjs/go/main/App.js).

/** One for all scopes: a page only ever has the one tree, whatever it was saved under. */
const LAYOUT = "qterm.phone.layout";
const SCOPE = "qterm.phone.scope";
const FRONT = "qterm.phone.front";

/**
 * A phone keeps its own layout even when rotated to landscape, where its width
 * crosses NARROW_MAX_PX: its shorter side is still phone-sized.
 */
const usesPhoneLayout = (): boolean =>
  isNarrow() ||
  (typeof window !== "undefined" &&
    isTouch() &&
    Math.min(window.innerWidth, window.innerHeight) <= NARROW_MAX_PX);

export async function GetLayout(scope: string) {
  const own = usesPhoneLayout() ? readDeviceJSON<SplitNode | null>(LAYOUT, null) : null;
  return own ?? engine.GetLayout(scope);
}

export async function SaveLayout(scope: string, layout: unknown): Promise<void> {
  if (usesPhoneLayout()) writeDeviceJSON(LAYOUT, layout);
  else await engine.SaveLayout(scope, layout as never);
}

export async function SaveActiveScope(scope: string): Promise<void> {
  if (usesPhoneLayout()) writeDevice(SCOPE, scope);
  else await engine.SaveActiveScope(scope);
}

/** The engine goes by it too, for who is looking at what. */
export async function SetFocusedSession(tabId: string): Promise<void> {
  if (usesPhoneLayout()) writeDevice(FRONT, tabId);
  await engine.SetFocusedSession(tabId);
}

/** The tab that was in front, which of several panes a phone can't tell by itself. */
export const phoneFront = (): string | null => (usesPhoneLayout() ? readDevice(FRONT) : null);

/** Where to start, when the phone has been somewhere itself. */
export const phoneScope = (): string | null => (usesPhoneLayout() ? readDevice(SCOPE) : null);
