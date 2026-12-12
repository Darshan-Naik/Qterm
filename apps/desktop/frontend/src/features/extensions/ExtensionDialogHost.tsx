import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExtensionFrame } from "./ExtensionFrame";
import { useOpenExtensionDialog, setOpenExtensionDialog } from "./runtimeStore";

/** Modal host for contributes.dialogs opened via ui.openDialog. */
export function ExtensionDialogHost() {
  const dialog = useOpenExtensionDialog();
  if (!dialog) return null;

  const width = dialog.width || 520;
  const height = dialog.height || 420;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4">
      <div
        className="flex max-h-[90vh] flex-col overflow-hidden rounded-xl border border-border/60 bg-background shadow-xl"
        style={{ width: Math.min(width, 900), height: Math.min(height, 720) }}
        role="dialog"
        aria-label={dialog.title}
      >
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border/40 px-3">
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{dialog.title}</span>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label="Close dialog"
            onClick={() => setOpenExtensionDialog(null)}
          >
            <X className="size-3.5" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <ExtensionFrame
            extensionId={dialog.extensionId}
            entry={dialog.entry}
            context={{ dialog: dialog.dialogId }}
            className="min-h-full"
            minHeight={160}
          />
        </div>
      </div>
    </div>
  );
}
