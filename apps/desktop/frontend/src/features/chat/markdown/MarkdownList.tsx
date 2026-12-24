import type { Tokens } from "marked";
import { Square, SquareCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { MarkdownBlocks } from "./MarkdownBlocks";

export function MarkdownList({ token, path }: { token: Tokens.List; path: string }) {
  const Tag = token.ordered ? "ol" : "ul";
  return (
    <Tag
      start={token.ordered && token.start !== "" && token.start !== 1 ? Number(token.start) : undefined}
      className={cn("space-y-1 pl-5", token.ordered ? "list-decimal" : "list-disc")}
    >
      {token.items.map((item, i) => (
        <li key={i} className={cn("break-words", item.task && "relative -ml-5 list-none pl-5")}>
          {item.task ? <TaskMark done={!!item.checked} /> : null}
          <MarkdownBlocks tokens={item.tokens} path={`${path}.${i}`} tight={!token.loose} />
        </li>
      ))}
    </Tag>
  );
}

function TaskMark({ done }: { done: boolean }) {
  const Icon = done ? SquareCheck : Square;
  return (
    <Icon
      aria-label={done ? "Done" : "To do"}
      className={cn("absolute left-0 top-[0.3em] size-3.5", done ? "text-primary" : "text-muted-foreground")}
    />
  );
}
