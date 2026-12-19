import { Copy, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { siteLabel } from "./passwordsModel";
import { copyBrowserPassword, removeBrowserPassword } from "./passwordsApi";
import type { PasswordAccount } from "./types";

type SavedPasswordRowProps = { account: PasswordAccount };

/** One saved sign-in: site, username, copy and remove. */
export function SavedPasswordRow({ account }: SavedPasswordRowProps) {
  const copy = () =>
    void copyBrowserPassword(account.id)
      .then(() => toast.success("Password copied", { description: "Cleared from the clipboard in a minute." }))
      .catch((e) => {
        const msg = e instanceof Error ? e.message : String(e ?? "");
        if (!/not confirmed/i.test(msg)) toast.error(msg || "Couldn't copy the password");
      });
  const remove = () =>
    void removeBrowserPassword(account.id).catch(() => toast.error("Couldn't remove it"));

  return (
    <div className="flex items-center gap-3 px-4 py-2">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px]">{siteLabel(account.origin)}</div>
        <div className="truncate text-[11.5px] text-muted-foreground">
          {account.username || "No username"}
        </div>
      </div>
      <Button size="icon" variant="ghost" className="size-7" aria-label="Copy password" title="Copy password" onClick={copy}>
        <Copy className="size-3.5" />
      </Button>
      <Button size="icon" variant="ghost" className="size-7" aria-label="Remove" title="Remove" onClick={remove}>
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  );
}
