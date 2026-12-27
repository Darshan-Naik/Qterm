import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { runExtensionCommand } from "./commands";
import { ExtensionBoundary } from "./ExtensionBoundary";
import { ExtensionIcon } from "./ExtensionIcon";
import type { ExtensionChatAction, ExtensionInfo } from "./types";

/** An icon button in the chat that runs one of an extension's commands, handed what `args` returns. */
export function ExtensionActionButton({
  ext,
  action,
  args,
  className,
}: {
  ext: ExtensionInfo;
  action: ExtensionChatAction;
  args: () => Record<string, unknown>;
  className?: string;
}) {
  return (
    <WithTooltip label={action.title} side="top">
      <button
        type="button"
        aria-label={action.title}
        data-extension-action={`${ext.id}:${action.id}`}
        onClick={() => void runExtensionCommand(ext, action.command, args())}
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
          className,
        )}
      >
        <ExtensionBoundary extensionId={ext.id} silent>
          <ExtensionIcon extensionId={ext.id} icon={action.icon || "puzzle"} className="size-3.5" />
        </ExtensionBoundary>
      </button>
    </WithTooltip>
  );
}
