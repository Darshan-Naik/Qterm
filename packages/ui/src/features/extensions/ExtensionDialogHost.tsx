import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ExtensionBoundary } from "./ExtensionBoundary";
import { ExtensionFrame } from "./ExtensionFrame";
import {
  closeExtensionDialog,
  closeExtensionMenu,
  useExtensionOverlays,
  type OpenExtensionDialog,
} from "./overlays";
import { useActiveExtensions } from "./store";

const DEFAULT_WIDTH = 480;
const DEFAULT_HEIGHT = 320;

function ExtensionDialog({ open }: { open: OpenExtensionDialog }) {
  const { dialog } = open;
  const [height, setHeight] = useState(dialog.height ?? DEFAULT_HEIGHT);
  return (
    <Dialog open onOpenChange={(next) => !next && closeExtensionDialog(null)}>
      <DialogContent
        style={{ width: dialog.width ?? DEFAULT_WIDTH, maxWidth: "calc(100% - 2rem)" }}
        data-extension-dialog={`${open.extensionId}:${dialog.id}`}
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{open.title}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div className="min-h-0 shrink overflow-hidden" style={{ height }}>
            <ExtensionFrame
              extensionId={open.extensionId}
              entry={dialog.entry}
              kind="dialog"
              viewId={dialog.id}
              title={open.title}
              params={open.params}
              // Only a dialog that didn't fix its height follows its page.
              onHeight={dialog.height ? undefined : (next) => setHeight(Math.min(720, Math.max(80, next)))}
            />
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One of an extension's pages as a dialog. The page closes it with a result
 * (ui.closeDialog); Escape, the backdrop and the close button dismiss it with
 * none. Mounted once, in the main window.
 */
export function ExtensionDialogHost() {
  const { dialog, menu } = useExtensionOverlays();
  const extensions = useActiveExtensions();
  // What an extension has up goes with it when it is switched off.
  useEffect(() => {
    const gone = (id: string) => !extensions.some((e) => e.id === id);
    if (dialog && gone(dialog.extensionId)) closeExtensionDialog(null);
    if (menu && gone(menu.extensionId)) closeExtensionMenu(null);
  }, [extensions, dialog, menu]);

  return (
    <AnimatePresence>
      {dialog ? (
        <ExtensionBoundary
          key={dialog.requestId ?? dialog.dialog.id}
          extensionId={dialog.extensionId}
          silent
          onError={() => closeExtensionDialog(null)}
        >
          <ExtensionDialog open={dialog} />
        </ExtensionBoundary>
      ) : null}
    </AnimatePresence>
  );
}
