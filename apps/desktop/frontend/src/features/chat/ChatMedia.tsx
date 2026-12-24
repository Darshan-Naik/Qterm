import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { ChatPicture } from "./ChatPicture";
import { embedTarget, type ChatEmbed } from "./embeds";
import { useChatTimeline } from "./chatTimelineContext";
import { MarkdownLink } from "./markdown/MarkdownLink";
import { useChatMediaFile } from "./useChatMediaFile";

type ChatMediaProps = {
  embed: ChatEmbed;
  alt: string;
  /** In the middle of a sentence or a table, rather than on a line of its own. */
  inline?: boolean;
};

/** A picture, video or sound a reply embeds, or a link where it can't be shown. */
export function ChatMedia({ embed, alt, inline }: ChatMediaProps) {
  const { sessionId } = useChatTimeline();
  const onDisk = embed.from === "disk" && embed.kind !== "link" ? embed.path : null;
  const file = useChatMediaFile(sessionId, onDisk);
  const src = embed.from === "web" && embed.kind === "image" ? embed.url : file;
  const [failed, setFailed] = useState(false);
  // Another file, or the same one made again, gets its own chance.
  useEffect(() => setFailed(false), [src]);

  if (embed.kind === "link") return <MarkdownLink href={embed.url}>{alt || embed.url}</MarkdownLink>;
  // Still being looked for: nothing yet, rather than a note that it's missing.
  if (src === undefined) return null;
  if (!src || failed) {
    return (
      <span className="text-[12px] text-muted-foreground">Couldn't show {alt || embedTarget(embed)}</span>
    );
  }
  const onError = () => setFailed(true);
  const size = inline ? "max-h-48 max-w-full" : "max-h-96 max-w-full";
  switch (embed.kind) {
    case "video":
      return (
        <video
          src={src}
          controls
          playsInline
          preload="metadata"
          aria-label={alt}
          onError={onError}
          className={cn("rounded-lg border border-border/60", size)}
        />
      );
    case "audio":
      return <audio src={src} controls preload="metadata" aria-label={alt} onError={onError} className="w-full max-w-md" />;
    default:
      return <ChatPicture src={src} alt={alt} onError={onError} className={size} />;
  }
}
