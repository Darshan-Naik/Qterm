import { useEffect, useSyncExternalStore } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { PasswordOffer } from "./types";

// Main keeps an offer for five minutes; the bar shows the newest per tab.
const OFFER_SHOWN_MS = 5 * 60_000;

let offers: Record<string, PasswordOffer & { at: number }> = {};
const listeners = new Set<() => void>();
let subscribed = false;

function emit() {
  for (const l of listeners) l();
}

function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  (EventsOn as any)("browser:password-offer", (o: PasswordOffer | null) => {
    if (!o?.id || !o.tabId) return;
    offers = { ...offers, [o.tabId]: { ...o, at: Date.now() } };
    emit();
  });
}

/** Drops a tab's offer once it's answered. */
export function clearPasswordOffer(tabId: string) {
  if (!offers[tabId]) return;
  const next = { ...offers };
  delete next[tabId];
  offers = next;
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The pending offer to save a sign-in made in a tab, if any. */
export function usePasswordOffer(tabId: string | null | undefined): PasswordOffer | null {
  useEffect(ensureSubscribed, []);
  const all = useSyncExternalStore(subscribe, () => offers);
  if (!tabId) return null;
  const o = all[tabId];
  if (!o || Date.now() - o.at > OFFER_SHOWN_MS) return null;
  return o;
}
