import { Settings2 } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { openSettings } from "@/store/ui";

/** The way from the picker to Settings › Providers. */
export function ManageAgentsButton({
  side,
  className,
  onManage,
}: {
  side: "top" | "left";
  className?: string;
  onManage: () => void;
}) {
  return (
    <WithTooltip label="Manage providers" side={side}>
      <button
        type="button"
        aria-label="Manage providers"
        onClick={() => {
          onManage();
          openSettings("agent");
        }}
        className={cn(
          "flex shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
          className
        )}
      >
        <Settings2 className="size-3.5" />
      </button>
    </WithTooltip>
  );
}
