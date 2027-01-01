import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ImageView } from "@/features/files/viewers/ImageView";

type ChatImageDialogProps = {
  src: string;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** An image from the conversation on a stage of its own, to zoom and pan as in the file viewer. */
export function ChatImageDialog({ src, name, open, onOpenChange }: ChatImageDialogProps) {
  const [bar, setBar] = useState<HTMLElement | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        style={{ maxWidth: "90vw", height: "85vh" }}
        onOpenAutoFocus={(e) => {
          // On the picture, for + and - to zoom it straight away.
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-tab-focus]")?.focus();
        }}
      >
        <DialogHeader className="flex-row items-center gap-3 py-3">
          <DialogTitle className="min-w-0 flex-1 truncate text-sm" data-truncate-title="">
            {name}
          </DialogTitle>
          <DialogDescription className="sr-only">Larger view of the image</DialogDescription>
          <div ref={setBar} className="flex h-6 shrink-0 items-center" />
        </DialogHeader>
        <div className="min-h-0 flex-1">
          <ImageView url={src} name={name} bar={bar} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
