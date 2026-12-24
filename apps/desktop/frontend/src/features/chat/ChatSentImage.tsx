import { memo, useState } from "react";
import { ChatImageDialog } from "./ChatImageDialog";
import { useChatTimeline } from "./chatTimelineContext";
import { useChatMediaFile } from "./useChatMediaFile";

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
  const { sessionId } = useChatTimeline();
  const [open, setOpen] = useState(false);
  const large = useChatMediaFile(sessionId, open && full ? full : null);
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

  return (
    <>
      <button
        type="button"
        aria-label={`Open ${name.toLowerCase()} larger`}
        onClick={() => setOpen(true)}
        className="cursor-zoom-in rounded-md transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {image}
      </button>
      {open ? <ChatImageDialog src={large || src} name={name} open onOpenChange={setOpen} /> : null}
    </>
  );
});
