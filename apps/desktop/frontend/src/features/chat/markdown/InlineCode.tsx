import { cn } from "@/lib/utils";
import { useChatTimeline } from "../chatTimelineContext";
import { parseInlineCodeFilePath } from "../markdownHelpers";
import { relativeTo } from "../toolInput";
import { useMentionedFile } from "../useMentionedFile";

const CODE_CLASS = "rounded bg-muted/80 px-1.5 py-0.5 font-mono text-[12px] text-foreground";

/** `code` in a sentence; a file it names, once found, opens at the line it gave. */
export function InlineCode({ text }: { text: string }) {
  const { cwd, onOpenFile } = useChatTimeline();
  const file = onOpenFile ? parseInlineCodeFilePath(text) : null;
  const abs = useMentionedFile(cwd, file?.path ?? null);
  if (!file || !abs || !onOpenFile) return <code className={CODE_CLASS}>{text}</code>;
  const line = file.line ? `:${file.line}` : "";
  return (
    <button
      type="button"
      title={`Open ${relativeTo(cwd, abs)}${line}`}
      onClick={() => onOpenFile(`${abs}${line}`)}
      className={cn(
        CODE_CLASS,
        "inline cursor-pointer underline decoration-border underline-offset-2 transition-colors hover:bg-accent hover:text-primary hover:decoration-primary"
      )}
    >
      {text}
    </button>
  );
}
