// Qterm on the web: the same page as the Mac app's, joined to an engine that is
// somewhere else. It gets there through this site's own /engine, which is only
// there in development so far (vite.config.ts). Still to come: signing in with an
// account, and a relay the user's computers connect out to.
import { forgetSignIn, keySignIn } from "@qterm/ui/engine/keySignIn";
import { joinEngine } from "@qterm/ui/engine/socketLink";

const token = await keySignIn();
await joinEngine({
  address: `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/engine/link`,
  token,
  signedOut: () => {
    forgetSignIn(token);
    return "Sign in again to go on.";
  },
});
void import("@qterm/ui/main");
