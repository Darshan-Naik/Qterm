import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { siteLabel } from "./passwordsModel";
import { allowPasswordSite } from "./passwordsApi";

type NeverSiteRowProps = { origin: string };

/** A site set to never save, with a way back. */
export function NeverSiteRow({ origin }: NeverSiteRowProps) {
  return (
    <div className="flex items-center gap-3 px-4 py-2">
      <div className="min-w-0 flex-1 truncate text-[12.5px]">{siteLabel(origin)}</div>
      <Button
        size="sm"
        variant="ghost"
        className="h-7 px-2 text-[11.5px]"
        onClick={() => void allowPasswordSite(origin).catch(() => toast.error("Couldn't change it"))}
      >
        Allow
      </Button>
    </div>
  );
}
