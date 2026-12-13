import { MessageSquare, Terminal } from "lucide-react";
import { cn } from "@/lib/utils";

/** Compact segmented view switcher for sessions that support both Chat and Terminal. */
export function PaneViewSwitch({
  view,
  onSelect,
  dimmed = false,
  className,
}: {
  view: "chat" | "cli";
  onSelect: (next: "chat" | "cli") => void;
  dimmed?: boolean;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label="Session view"
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-border/60 bg-background/60 p-0.5 transition-opacity titlebar-no-drag",
        dimmed && "opacity-55 group-hover/chrome:opacity-100 focus-within:opacity-100",
        className
      )}
    >
      <button
        type="button"
        role="tab"
        aria-selected={view === "chat"}
        className={cn(
          "inline-flex h-full cursor-pointer items-center gap-1 rounded-[4px] px-1.5 text-[11px] font-medium transition-colors",
          view === "chat"
            ? "bg-secondary text-foreground"
            : "text-muted-foreground hover:text-foreground"
        )}
        onClick={() => {
          if (view !== "chat") onSelect("chat");
        }}
      >
        <MessageSquare className="size-3 shrink-0 opacity-75" />
        <span>Chat</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={view === "cli"}
        className={cn(
          "inline-flex h-full cursor-pointer items-center gap-1 rounded-[4px] px-1.5 text-[11px] font-medium transition-colors",
          view === "cli"
            ? "bg-secondary text-foreground"
            : "text-muted-foreground hover:text-foreground"
        )}
        onClick={() => {
          if (view !== "cli") onSelect("cli");
        }}
      >
        <Terminal className="size-3 shrink-0 opacity-75" />
        <span>Terminal</span>
      </button>
    </div>
  );
}
