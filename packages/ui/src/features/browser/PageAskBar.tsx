import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type PageAskBarProps = {
  icon: LucideIcon;
  /** What is asked, in one line. */
  question: ReactNode;
  /** The answers, the main one last. */
  children: ReactNode;
};

/** Something the page in a tab needs an answer to, over the page. */
export function PageAskBar({ icon: Icon, question, children }: PageAskBarProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border/60 px-3 py-1 text-xs">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-32 flex-1 break-words">{question}</span>
      <div className="ml-auto flex shrink-0 items-center gap-1">{children}</div>
    </div>
  );
}
