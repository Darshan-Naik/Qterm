import { toast } from "sonner";
import { errorText } from "./address";
import { refreshBrowserExtensions, reportExtensionInstall, type ExtensionInstallResult } from "./browserExtrasApi";

/** Installs an extension and says how it went. `label` is what to say meanwhile. Resolves whether it was added. */
export async function runExtensionInstall(label: string, install: () => Promise<ExtensionInstallResult>): Promise<boolean> {
  const pending = toast.loading(label);
  try {
    const res = await install();
    toast.dismiss(pending);
    const added = reportExtensionInstall(res);
    await refreshBrowserExtensions();
    return added;
  } catch (e) {
    toast.error(errorText(e, "Couldn't install extension"), { id: pending });
    return false;
  }
}
