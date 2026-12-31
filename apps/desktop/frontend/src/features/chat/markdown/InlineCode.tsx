import { cn } from "@/lib/utils";
import { useChatTimeline } from "../chatTimelineContext";
import { parseInlineCodeFilePath } from "../markdownHelpers";
import { relativeTo } from "../toolInput";
import { useMentionedFile } from "../useMentionedFile";

const CODE_BASE = "rounded bg-muted/80 px-1.5 py-0.5 font-mono text-xs";

/** `code` in a sentence; a file it names, once found, opens at the line it gave. */
export function InlineCode({ text }: { text: string }) {
  const { cwd, onOpenFile } = useChatTimeline();
  const file = onOpenFile ? parseInlineCodeFilePath(text) : null;
  const abs = useMentionedFile(cwd, file?.path ?? null);
  if (!file || !abs || !onOpenFile) return <code className={cn(CODE_BASE, "text-foreground")}>{text}</code>;
  const line = file.line ? `:${file.line}` : "";
  const open = () => onOpenFile(`${abs}${line}`);
  return (
    <code
      role="button"
      tabIndex={0}
      title={`Open ${relativeTo(cwd, abs)}${line}`}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        open();
      }}
      className={cn(
        CODE_BASE,
        "cursor-pointer text-primary underline-offset-2 transition-colors hover:bg-hover hover:underline focus-ring"
      )}
    >
      {text}
    </code>
  );
}
