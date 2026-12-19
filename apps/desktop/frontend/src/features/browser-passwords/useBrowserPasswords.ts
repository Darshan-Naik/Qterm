import { useEffect } from "react";
import { invalidateQuery, useQuery } from "qortex-query-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { listBrowserPasswords } from "./passwordsApi";

export const BROWSER_PASSWORDS_KEY = ["browser-passwords"] as const;

let subscribed = false;

// Main says when the list changed (a save, a removal, an import), so every
// view refetches from one listener.
function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  (EventsOn as any)("browser:passwords-changed", () => invalidateQuery(BROWSER_PASSWORDS_KEY));
}

/** Saved sign-ins (no passwords), never-saved sites and the offer switch. */
export function useBrowserPasswords() {
  useEffect(ensureSubscribed, []);
  return useQuery(BROWSER_PASSWORDS_KEY, {
    fetcher: listBrowserPasswords,
    staleTime: 30_000,
    refetchOnSubscribe: "always",
  });
}
