import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { FsReveal } from "../../../../wailsjs/go/main/App";

/** Shows where a skill, plugin, server or marketplace is kept, in Finder. */
export function revealTool(path: string): void {
  void FsReveal("", path)
    .then((res) => {
      if (!res?.ok) toast.error(res?.error || "Couldn't reveal it");
    })
    .catch((e: unknown) => toast.error(errorMessage(e, "Couldn't reveal it")));
}
