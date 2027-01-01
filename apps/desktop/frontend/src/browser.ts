// A browser on this Mac, or on another device of the user's: the page starts once
// it is joined to the engine, which serves it (see window.ts). Nothing of Wails is
// in it.
import { forgetSignIn, keySignIn } from "@qterm/ui/engine/keySignIn";
import { joinEngine } from "@qterm/ui/engine/socketLink";

const here = location.hostname === "127.0.0.1" || location.hostname === "localhost";
const token = await keySignIn();

await joinEngine({
  address: `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/engine/link`,
  token,
  signedOut: () => {
    forgetSignIn(token);
    return here
      ? "Open it again from Qterm: Settings, Machines, Use in a browser."
      : "Scan a new code from your Mac: Qterm, Settings, Machines, Use on your phone.";
  },
  away: here
    ? undefined
    : "Your Mac may be asleep, or Tailscale off on it or on this device. This page carries on as soon as it is back.",
});
void import("@qterm/ui/main");
