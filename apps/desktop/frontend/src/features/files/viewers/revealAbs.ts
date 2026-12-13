import { toast } from "sonner";
import { FsReveal } from "../../../../wailsjs/go/main/App";

/** Show a file in Finder by its absolute path. */
export function revealAbsolute(abs: string) {
  void FsReveal("", abs).catch((e) => toast.error(String((e as { message?: string })?.message || e || "Could not reveal")));
}
