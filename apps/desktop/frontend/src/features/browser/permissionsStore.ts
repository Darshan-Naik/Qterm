import { useEffect, useMemo, useSyncExternalStore } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { withRequest, withoutRequest, type PermissionRequest } from "./sitePermissions";

// Kept outside the panel: a tab may ask while another one is showing.
let requests: PermissionRequest[] = [];
const listeners = new Set<() => void>();
let subscribed = false;

function set(next: PermissionRequest[]) {
  if (next === requests) return;
  requests = next;
  for (const l of listeners) l();
}

function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  EventsOn("browser:permission", (r: PermissionRequest) => set(withRequest(requests, r)));
  EventsOn("browser:permission-settled", (r: PermissionRequest) => set(withoutRequest(requests, r.id)));
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** What a tab's pages are waiting for the user to allow, oldest first. */
export function usePermissionRequests(tabId: string): PermissionRequest[] {
  useEffect(ensureSubscribed, []);
  const all = useSyncExternalStore(subscribe, () => requests);
  return useMemo(() => all.filter((r) => r.tabId === tabId), [all, tabId]);
}
