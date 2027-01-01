import { TriangleAlert } from "lucide-react";
import { InlineMarkdown } from "@/components/markdown/InlineMarkdown";

/** A connection a bot was working without, over the reply it came with. */
export function BotWarning({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-1.5 pb-1 text-xs text-muted-foreground">
      <TriangleAlert className="mt-0.5 size-3 shrink-0 text-status-waiting" aria-hidden />
      <span className="min-w-0 break-words">
        <InlineMarkdown text={text} />
      </span>
    </div>
  );
}
