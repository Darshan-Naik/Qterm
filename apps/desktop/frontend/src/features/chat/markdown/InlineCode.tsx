import { cn } from "@/lib/utils";
import { useChatTimeline } from "../chatTimelineContext";
import { parseInlineCodeFilePath } from "../markdownHelpers";

const CODE_CLASS = "rounded bg-muted/80 px-1.5 py-0.5 font-mono text-[12px] text-foreground";

/** `code` in a sentence; a file it names opens at the line it gave. */
export function InlineCode({ text }: { text: string }) {
  const { onOpenFile } = useChatTimeline();
  const file = onOpenFile ? parseInlineCodeFilePath(text) : null;
  if (!file || !onOpenFile) return <code className={CODE_CLASS}>{text}</code>;
  const target = file.line ? `${file.path}:${file.line}` : file.path;
  return (
    <button
      type="button"
      title={`Open ${target}`}
      onClick={() => onOpenFile(target)}
      className={cn(
        CODE_CLASS,
        "inline cursor-pointer underline decoration-border underline-offset-2 transition-colors hover:bg-accent hover:text-primary hover:decoration-primary"
      )}
    >
      {text}
    </button>
  );
}
