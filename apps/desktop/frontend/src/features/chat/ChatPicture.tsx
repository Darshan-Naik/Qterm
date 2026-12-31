import { useState } from "react";
import { AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import { ChatImageDialog } from "./ChatImageDialog";

type ChatPictureProps = {
  src: string;
  alt: string;
  className?: string;
  onError?: () => void;
};

/** An image in the conversation that opens larger on a click. */
export function ChatPicture({ src, alt, className, onError }: ChatPictureProps) {
  const [open, setOpen] = useState(false);
  const name = alt || "Image";
  return (
    <>
      <button
        type="button"
        aria-label={`Open ${name} larger`}
        onClick={() => setOpen(true)}
        className="inline-block min-w-0 max-w-full cursor-zoom-in rounded-lg align-top transition-opacity hover:opacity-85 focus-ring"
      >
        <img
          src={src}
          alt={alt}
          loading="lazy"
          draggable={false}
          onError={onError}
          className={cn("rounded-lg border border-border/60", className)}
        />
      </button>
      <AnimatePresence>
        {open ? <ChatImageDialog src={src} name={name} open onOpenChange={setOpen} /> : null}
      </AnimatePresence>
    </>
  );
}
