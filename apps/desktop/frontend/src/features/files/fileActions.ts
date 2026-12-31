import { toast } from "sonner";
import { browserProjectOf, openBrowserPanel } from "@/features/browser";
import { openInBrowserTab } from "@/features/browser/actions";
import { uiStore } from "@/store/store";
import { FsReveal } from "../../../wailsjs/go/main/App";

/** Shows a file in Finder. */
export function revealFile(absPath: string) {
  const failed = (why?: string) => toast.error("Could not reveal file", { description: why || undefined });
  void FsReveal("", absPath).then(
    (res) => {
      if (res && !res.ok) failed(res.error);
    },
    () => failed(),
  );
}

export function copyFilePath(path: string, relative = false) {
  void navigator.clipboard?.writeText(path).then(
    () => toast.success(relative ? "Relative path copied" : "Path copied", { description: path }),
    () => toast.error("Could not copy path"),
  );
}

/** Opens a page of the project as it looks, in the built-in browser. */
export function openPageInBrowser(projectId: string | null, absPath: string) {
  const target = projectId || browserProjectOf(uiStore.get());
  openBrowserPanel(target);
  void openInBrowserTab(target, `file://${absPath.split("/").map(encodeURIComponent).join("/")}`);
}
