import { memo, useMemo } from "react";
import { cn } from "@/lib/utils";
import { MarkdownBlocks } from "./markdown/MarkdownBlocks";
import { MarkdownCardsContext } from "./markdown/markdownCards";
import { lexMarkdown } from "./markdown/markdownTokens";

type ChatMarkdownProps = {
  source: string;
  className?: string;
  /** Draw charts, diagrams, runnable commands and extension blocks as cards, for this reply (its item id). */
  cardsFor?: string;
};

/** Markdown drawn as elements, never as HTML: what an agent quotes can't run or load anything. */
export const ChatMarkdown = memo(function ChatMarkdown({ source, className, cardsFor }: ChatMarkdownProps) {
  const tokens = useMemo(() => lexMarkdown(source), [source]);
  return (
    <MarkdownCardsContext.Provider value={cardsFor ?? null}>
      <div className={cn("space-y-2 text-[13.5px] leading-relaxed text-foreground/95", className)}>
        <MarkdownBlocks tokens={tokens} />
      </div>
    </MarkdownCardsContext.Provider>
  );
});
