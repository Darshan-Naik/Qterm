import { memo, useMemo, useState } from "react";
import { Check, Copy, GitFork, RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ChatMessageAction } from "./ChatMessageAction";
import { useChatTimeline } from "./chatTimelineContext";
import { tokenizeUserMessage } from "./markdownHelpers";
import type { ChatItem } from "./types";

type UserAttachmentImage = {
  dataUrl?: string;
  data?: string;
  mediaType?: string;
  name?: string;
};

type UserChatItem = ChatItem & {
  images?: UserAttachmentImage[];
};

function resolveImageSrc(img: UserAttachmentImage): string | null {
  if (img.dataUrl && /^data:image\//i.test(img.dataUrl)) return img.dataUrl;
  if (img.data && img.mediaType && /^image\//i.test(img.mediaType)) {
    return `data:${img.mediaType};base64,${img.data}`;
  }
  return null;
}

/** The user's message, with copy and, where the agent can, rewind and fork beside it on hover. */
export const ChatUserMessage = memo(function ChatUserMessage({ item }: { item: ChatItem }) {
  const { onRewind, onFork, onOpenFile, branchBlocked, disabled } = useChatTimeline();
  const [copied, setCopied] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<{ src: string; name: string } | null>(null);
  const text = item.text || "";
  const branchable = !disabled && !!text.trim();

  const tokens = useMemo(() => tokenizeUserMessage(text), [text]);
  const thumbnails = useMemo(() => {
    const raw = (item as UserChatItem).images;
    if (!Array.isArray(raw) || raw.length === 0) return [];
    return raw
      .map((img, i) => {
        const src = resolveImageSrc(img);
        if (!src) return null;
        return { src, name: img.name || `Attachment ${i + 1}` };
      })
      .filter((x): x is { src: string; name: string } => x !== null);
  }, [item]);

  const unshownCount = Math.max(0, (item.imageCount || 0) - thumbnails.length);

  return (
    <div className="group/user flex items-start justify-end gap-1 pt-4" data-chat-user={item.id}>
      <div className="mt-1.5 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover/user:opacity-100">
        {text ? (
          <ChatMessageAction
            label={copied ? "Copied" : "Copy message"}
            icon={copied ? Check : Copy}
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1400);
              });
            }}
          />
        ) : null}
        {branchable && onRewind ? (
          <ChatMessageAction
            label="Rewind to here"
            icon={RotateCcw}
            blocked={branchBlocked}
            onClick={() => onRewind(item)}
          />
        ) : null}
        {branchable && onFork ? (
          <ChatMessageAction
            label="Fork from here"
            icon={GitFork}
            blocked={branchBlocked}
            onClick={() => onFork(item)}
          />
        ) : null}
      </div>
      <div className="max-w-[85%] rounded-2xl rounded-br-none border border-border/60 bg-muted/50 px-4 py-2.5 text-[13.5px] leading-relaxed text-foreground">
        {thumbnails.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {thumbnails.map((img, i) => (
              <button
                key={`${img.name}-${i}`}
                type="button"
                title={`View ${img.name}`}
                onClick={() => setZoomedImage(img)}
                className="group/thumb relative overflow-hidden rounded-md border border-border/60 bg-background/40 transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <img
                  src={img.src}
                  alt={img.name}
                  className="size-16 object-cover"
                  draggable={false}
                />
              </button>
            ))}
          </div>
        ) : null}
        {unshownCount > 0 ? (
          <p className="pb-1 text-[11.5px] text-muted-foreground">
            {unshownCount === 1 ? "1 file attached" : `${unshownCount} files attached`}
          </p>
        ) : null}
        <p className="whitespace-pre-wrap break-words">
          {tokens.map((tok, i) => {
            if (tok.kind === "text") return <span key={i}>{tok.value}</span>;
            if (tok.kind === "command") {
              return (
                <span
                  key={i}
                  className="rounded bg-primary/15 px-1 py-px font-mono text-[12.5px] font-medium text-primary"
                >
                  {tok.value}
                </span>
              );
            }
            if (tok.kind === "skill") {
              return (
                <span
                  key={i}
                  className="rounded bg-[color:var(--color-status-running)]/15 px-1 py-px font-mono text-[12.5px] font-medium text-[color:var(--color-status-running)]"
                >
                  {tok.value}
                </span>
              );
            }
            if (onOpenFile) {
              return (
                <button
                  key={i}
                  type="button"
                  title={`Open ${tok.path}`}
                  onClick={() => onOpenFile(tok.path)}
                  className="inline cursor-pointer rounded bg-accent/80 px-1 py-px font-mono text-[12.5px] text-foreground underline-offset-2 transition-colors hover:bg-accent hover:text-primary hover:underline"
                >
                  {tok.value}
                </button>
              );
            }
            return (
              <span
                key={i}
                className="rounded bg-accent/80 px-1 py-px font-mono text-[12.5px] text-foreground"
              >
                {tok.value}
              </span>
            );
          })}
        </p>
      </div>

      <Dialog open={!!zoomedImage} onOpenChange={(open) => !open && setZoomedImage(null)}>
        <DialogContent className="max-w-4xl border-border/70 bg-background/95 p-3">
          <DialogTitle className="truncate pr-8 text-[13px] font-medium">
            {zoomedImage?.name || "Attachment"}
          </DialogTitle>
          <DialogDescription className="sr-only">Full-size attachment preview</DialogDescription>
          {zoomedImage ? (
            <div className="mt-1 flex max-h-[80vh] items-center justify-center overflow-auto">
              <img
                src={zoomedImage.src}
                alt={zoomedImage.name}
                className="max-h-[76vh] max-w-full rounded-md object-contain"
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
});
