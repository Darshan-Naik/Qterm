import { useSyncExternalStore } from "react";
import { DEFAULT_ACTIVITY_STYLE, type ActivityStyle } from "@/store/defaults";
import { GetActivityLook, SaveActivityStyle } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

/**
 * How activity is drawn, as the user picked it (Settings > Appearance). The app
 * works it out, art of an extension included, so every window draws the same
 * and needs nothing but this.
 */
export type ActivityLook = {
  style: ActivityStyle;
  /** An extension's image by state. */
  images?: Record<string, string>;
  /** Its shape is drawn in the colour an orb would have. */
  tint?: boolean;
};

let look: ActivityLook = { style: DEFAULT_ACTIVITY_STYLE };
let read = false;
const listeners = new Set<() => void>();

function show(next: unknown) {
  if (!next || typeof next !== "object") return;
  look = next as ActivityLook;
  for (const l of listeners) l();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  if (!read) {
    read = true;
    EventsOn("activity:look", show);
    void GetActivityLook().then(show).catch(() => undefined);
  }
  return () => {
    listeners.delete(onChange);
  };
}

const getLook = (): ActivityLook => look;

export function useActivityLook(): ActivityLook {
  return useSyncExternalStore(subscribe, getLook, getLook);
}

export function getActivityStyle(): ActivityStyle {
  return look.style;
}

/** The app reports the change back to every window, this one too. */
export async function saveActivityStyle(style: ActivityStyle) {
  await SaveActivityStyle(style);
}
