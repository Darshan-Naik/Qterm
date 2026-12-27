import { CalendarClock, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DeleteAutomation, SetAutomationArchived } from "../../../wailsjs/go/main/App";
import { WithTooltip } from "@/components/ui/tooltip";
import { confirm } from "@/lib/confirm";
import { invalidateAutomations } from "@/queries";
import type { Automation } from "./types";

const fail = (fallback: string) => (e: unknown) =>
  toast.error(String((e as { message?: string })?.message || e || fallback));

/** One archived automation in the sidebar archive: restore (paused) or delete on hover. */
export function ArchivedAutomationRow({ automation }: { automation: Automation }) {
  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete "${automation.name}"?`,
      description: "The automation and its run history will be removed.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    void DeleteAutomation(automation.id)
      .then(() => invalidateAutomations())
      .catch(fail("Could not delete automation"));
  };
  return (
    <div className="group/arch relative flex items-center gap-2 rounded-md px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
      <CalendarClock className="size-3 shrink-0 opacity-70" />
      <span className="min-w-0 flex-1 truncate" title={automation.name}>
        {automation.name}
      </span>
      <span className="shrink-0 text-[10px] text-muted-foreground/40 transition-opacity group-hover/arch:opacity-0 group-focus-within/arch:opacity-0">
        Automation
      </span>
      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity group-hover/arch:opacity-100 group-focus-within/arch:opacity-100">
        <WithTooltip label="Restore paused">
          <button
            type="button"
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            aria-label="Restore automation"
            onClick={() =>
              void SetAutomationArchived(automation.id, false)
                .then(() => invalidateAutomations())
                .catch(fail("Could not restore automation"))
            }
          >
            <RotateCcw className="size-3" />
          </button>
        </WithTooltip>
        <WithTooltip label="Delete forever">
          <button
            type="button"
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-destructive"
            aria-label="Delete automation forever"
            onClick={() => void onDelete()}
          >
            <Trash2 className="size-3" />
          </button>
        </WithTooltip>
      </div>
    </div>
  );
}
