import { useEffect, useState } from "react";
import { Loader2, Puzzle } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { runTabCommand } from "./actions";
import { browserExtensionsSupported, installExtensionFromStore, useBrowserExtensions } from "./browserExtrasApi";
import { runExtensionInstall } from "./runExtensionInstall";

/** On an extension's page in the Chrome Web Store: adds it here. Gone once it is. */
export function StoreExtensionButton({ tabId, extensionId }: { tabId: string; extensionId: string }) {
  const installed = useBrowserExtensions().some((e) => e.id === extensionId || e.key === extensionId);
  const [supported, setSupported] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void browserExtensionsSupported().then((ok) => alive && setSupported(ok));
    return () => {
      alive = false;
    };
  }, []);

  if (!supported || installed) return null;
  const add = async () => {
    setBusy(true);
    const added = await runExtensionInstall("Downloading from the Chrome Web Store…", () =>
      installExtensionFromStore(extensionId)
    );
    setBusy(false);
    if (added) runTabCommand(tabId, "reload");
  };
  return (
    <IconButton label="Add this extension to the browser" disabled={busy} className="text-primary" onClick={() => void add()}>
      {busy ? <Loader2 className="animate-spin" /> : <Puzzle />}
    </IconButton>
  );
}
