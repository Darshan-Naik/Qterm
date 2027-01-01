// A browser on this Mac: the page starts once it is joined to the engine, which
// serves it (see window.ts). Nothing of Wails is in it.
import { forgetSignIn, keySignIn } from "@qterm/ui/engine/keySignIn";
import { joinEngine } from "@qterm/ui/engine/socketLink";

await joinEngine({
  address: `ws://${location.host}/engine/link`,
  token: await keySignIn(),
  signedOut: () => {
    forgetSignIn();
    return "Open it again from Qterm: Settings, Machines, Use in a browser.";
  },
});
void import("@qterm/ui/main");
