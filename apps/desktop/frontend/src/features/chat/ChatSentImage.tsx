import { memo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ChatImage } from "../../../wailsjs/go/main/App";

/**
 * An image sent with a message. Opens larger from its full-size copy on disk
 * when one was kept; otherwise the thumbnail is all there is.
 */
export const ChatSentImage = memo(function ChatSentImage({
  src,
  full,
  n,
}: {
  src: string;
  full?: string;
  n: number;
}) {
  const [open, setOpen] = useState(false);
  // undefined until read; null when the copy is gone.
  const [large, setLarge] = useState<string | null | undefined>(undefined);
  const name = `Attached image ${n}`;
  const image = (
    <img
      src={src}
      alt={name}
      draggable={false}
      className="h-20 max-w-[160px] rounded-md border border-border/60 object-cover"
    />
  );
  if (!full) return image;

  const show = () => {
    setOpen(true);
    if (large !== undefined) return;
    void ChatImage(full)
      .then((r) => setLarge(r?.data && r.mime ? `data:${r.mime};base64,${r.data}` : null))
      .catch(() => setLarge(null));
  };

  return (
    <>
      <button
        type="button"
        aria-label={`Open ${name.toLowerCase()} larger`}
        onClick={show}
        className="cursor-zoom-in rounded-md transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {image}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl border-border/70 bg-background/95 p-3">
          <DialogTitle className="truncate pr-8 text-[13px] font-medium">{name}</DialogTitle>
          <DialogDescription className="sr-only">Full-size attachment preview</DialogDescription>
          <div className="mt-1 flex max-h-[80vh] items-center justify-center overflow-auto">
            <img
              src={large || src}
              alt={name}
              className="max-h-[76vh] max-w-full rounded-md object-contain"
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
});
