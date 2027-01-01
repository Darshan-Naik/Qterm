import { cn } from "@/lib/utils";

/** How many of a bot's replies the user hasn't seen. Nothing when there are none. */
export function BotUnread({ count, className }: { count: number | undefined; className?: string }) {
  if (!count) return null;
  return (
    <span
      title={`${count} unread`}
      className={cn(
        "inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-micro font-semibold leading-none tabular-nums text-primary-foreground",
        className
      )}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}
