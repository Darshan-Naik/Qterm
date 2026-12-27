import { useBarPlacement } from "@/components/bar-item";
import { WithTooltip } from "@/components/ui/tooltip";
import { runExtensionCommand } from "./commands";
import { ExtensionBarButton } from "./ExtensionBarButton";
import { ExtensionBarPopover } from "./ExtensionBarPopover";
import type { ExtensionBarEntry } from "./barItems";

/** One button an app extension adds to the title bar or the bottom bar. */
export function ExtensionBarItem({ entry }: { entry: ExtensionBarEntry }) {
  const { side } = useBarPlacement();
  if (entry.item.entry) return <ExtensionBarPopover entry={entry} />;
  return (
    <WithTooltip label={entry.item.title} side={side}>
      <ExtensionBarButton
        entry={entry}
        disabled={!entry.item.command}
        onClick={() => void runExtensionCommand(entry.extension, entry.item.command ?? "")}
      />
    </WithTooltip>
  );
}
