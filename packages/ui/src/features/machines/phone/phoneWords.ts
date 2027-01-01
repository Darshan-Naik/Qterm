/** What stands between the user and using Qterm from a phone, and the one way on. */
export type PhoneNeed = { hint: string; action: string; url?: string };

const NEEDS: Record<string, PhoneNeed> = {
  // What went wrong is said instead, when it is known.
  failed: { hint: "It didn't work.", action: "Try again" },
  missing: {
    hint: "This goes over Tailscale, a private network between your own devices. Get it for this Mac and your phone.",
    action: "Get Tailscale",
    url: "https://tailscale.com/download",
  },
  "signed-out": {
    hint: "Tailscale is off or signed out on this Mac. Open it and sign in.",
    action: "Check again",
  },
  "no-https": {
    hint: "Turn on HTTPS certificates for your Tailscale network: in its admin page, under DNS. This Mac's name there is then in the public list of certificates.",
    action: "Open admin page",
    url: "https://login.tailscale.com/admin/dns",
  },
};

/** Null when nothing is missing. */
export const phoneNeed = (state: string): PhoneNeed | null => NEEDS[state] ?? null;
