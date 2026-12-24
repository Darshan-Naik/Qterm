import { MarkdownView } from "@/components/markdown/MarkdownView";
import { cn } from "@/lib/utils";

/** A PR body or comment. */
export function PRMarkdown({ source, className }: { source: string; className?: string }) {
  if (!source.trim()) return null;
  return <MarkdownView source={source} breaks className={cn("min-w-0 text-[12.5px]", className)} />;
}
