import { memo } from "react";
import { FileText, X } from "lucide-react";
import { isPdf, type ComposerAttachment } from "./attachments";

type ComposerAttachmentsProps = {
  attachments: ComposerAttachment[];
  onRemove: (id: string) => void;
};

/** What goes with the message: a thumbnail per image, a tile per PDF. */
export const ComposerAttachments = memo(function ComposerAttachments({
  attachments,
  onRemove,
}: ComposerAttachmentsProps) {
  if (attachments.length === 0) return null;
  return (
    <div className="mb-2 flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
      {attachments.map((a) => (
        <div
          key={a.id}
          title={a.name}
          className="group/attachment relative size-14 overflow-hidden rounded-lg border border-border/60"
        >
          {isPdf(a) ? (
            <div className="flex size-full flex-col items-center justify-center gap-0.5 bg-muted/40 px-1 text-muted-foreground">
              <FileText className="size-4" />
              <span className="w-full truncate text-center text-micro">{a.name}</span>
            </div>
          ) : (
            <img
              src={`data:${a.mediaType};base64,${a.data}`}
              alt={a.name}
              className="size-full object-cover"
            />
          )}
          <button
            type="button"
            aria-label={`Remove ${a.name}`}
            onClick={() => onRemove(a.id)}
            className="focus-ring absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-background/90 text-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover/attachment:opacity-100 pointer-coarse:opacity-100"
          >
            <X className="size-2.5" />
          </button>
        </div>
      ))}
    </div>
  );
});
