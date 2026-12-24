import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type ChatImageDialogProps = {
  src: string;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** An image from the conversation, larger. Click it for its actual size. */
export function ChatImageDialog({ src, name, open, onOpenChange }: ChatImageDialogProps) {
  const [actual, setActual] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-auto max-w-[92vw] border-border/70 bg-background/95 p-3">
        <DialogTitle className="truncate pr-8 text-[13px] font-medium">{name}</DialogTitle>
        <DialogDescription className="sr-only">Larger view of the image</DialogDescription>
        <div className={cn("mt-1 max-h-[82vh] overflow-auto", !actual && "flex items-center justify-center")}>
          <img
            src={src}
            alt={name}
            onClick={() => setActual((v) => !v)}
            className={cn(
              "rounded-md",
              actual ? "max-w-none cursor-zoom-out" : "max-h-[80vh] max-w-full cursor-zoom-in object-contain"
            )}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
