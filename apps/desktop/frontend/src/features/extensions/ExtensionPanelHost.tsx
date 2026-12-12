import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExtensionFrame } from "./ExtensionFrame";
import { useOpenExtensionPanel, setOpenExtensionPanel } from "./runtimeStore";

/** Center-workspace host for contributes.panels opened via ui.openPanel. */
export function ExtensionPanelHost() {
  const panel = useOpenExtensionPanel();
  if (!panel) return null;

  return (
    <div className="flex h-full min-h-0 flex-col border-l border-border/40 bg-background">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border/40 px-3">
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{panel.title}</span>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 w-7 p-0"
          aria-label="Close panel"
          onClick={() => setOpenExtensionPanel(null)}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <ExtensionFrame
          extensionId={panel.extensionId}
          entry={panel.entry}
          context={{ panel: panel.panelId }}
          className="min-h-full"
          minHeight={200}
        />
      </div>
    </div>
  );
}
