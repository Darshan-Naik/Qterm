import { toast } from "sonner";
import { useBarPlacement } from "@/components/bar-item";
import { WithTooltip } from "@/components/ui/tooltip";
import { errorMessage } from "@/lib/errorMessage";
import { RunAppExtensionCommand } from "./api";
import { ExtensionBarButton } from "./ExtensionBarButton";
import { ExtensionBarPopover } from "./ExtensionBarPopover";
import type { ExtensionBarEntry } from "./barItems";

async function runCommand({ extension, item }: ExtensionBarEntry) {
  if (!item.command) return;
  const failed = `${item.title} failed`;
  try {
    const res = await RunAppExtensionCommand(extension.id, item.command, "");
    if (res && res.ok === false) toast.error(res.error || failed);
  } catch (e) {
    toast.error(errorMessage(e, failed));
  }
}

/** One button an app extension adds to the title bar or the bottom bar. */
export function ExtensionBarItem({ entry }: { entry: ExtensionBarEntry }) {
  const { side } = useBarPlacement();
  if (entry.item.entry) return <ExtensionBarPopover entry={entry} />;
  return (
    <WithTooltip label={entry.item.title} side={side}>
      <ExtensionBarButton
        entry={entry}
        disabled={!entry.item.command}
        onClick={() => void runCommand(entry)}
      />
    </WithTooltip>
  );
}
