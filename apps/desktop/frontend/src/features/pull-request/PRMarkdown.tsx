import { useMemo } from "react";
import { ChatMarkdown } from "@/features/chat/ChatMarkdown";
import { cn } from "@/lib/utils";
import { tidyGitHubMarkdown } from "./githubMarkdown";

/** A PR body or comment, through the chat's safe markdown renderer. */
export function PRMarkdown({ source, className }: { source: string; className?: string }) {
  const text = useMemo(() => tidyGitHubMarkdown(source), [source]);
  if (!text) return null;
  return (
    <ChatMarkdown
      source={text}
      className={cn("min-w-0 space-y-1.5 text-[12.5px] leading-relaxed", className)}
    />
  );
}
