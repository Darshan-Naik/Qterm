import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { errorMessage } from "@/lib/errorMessage";
import { cn } from "@/lib/utils";
import { ChatSend, ChatSetAutoCompact } from "../../../wailsjs/go/main/App";
import { AUTO_COMPACT_AGENT, AUTO_COMPACT_WINDOWS, compactLabel, compactNote } from "./autoCompact";
import type { ChatAutoCompact } from "./types";

const BUTTON_CLASS =
  "inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-accent/60 px-2 text-[12px] transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-45";

type AutoCompactControlsProps = {
  sessionId: string;
  used: number;
  autoCompact: ChatAutoCompact;
  /** The session isn't the user's to change. */
  locked?: boolean;
  /** The agent has work on: changing the size restarts it, so that waits. */
  busy?: boolean;
  /** The size in force changed; resolves once it has been read again. */
  onChanged: () => Promise<unknown>;
  onCompact?: () => void;
  className?: string;
};

/** When the agent summarises the conversation: at what size, how far off that is, and doing it now. */
export function AutoCompactControls({
  sessionId,
  used,
  autoCompact,
  locked = false,
  busy = false,
  onChanged,
  onCompact,
  className,
}: AutoCompactControlsProps) {
  // What was just picked, shown until the restarted agent has confirmed it.
  const [picked, setPicked] = useState<number | null>(null);
  const current = picked ?? autoCompact.window ?? AUTO_COMPACT_AGENT;

  const pick = async (next: number) => {
    if (next === current) return;
    setPicked(next);
    try {
      await ChatSetAutoCompact(sessionId, next);
    } catch (e) {
      toast.error("Couldn't change auto-compact", { description: errorMessage(e, "") || undefined });
    }
    await onChanged();
    setPicked(null);
  };

  const compact = async () => {
    onCompact?.();
    try {
      await ChatSend(sessionId, "/compact", []);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't compact"));
    }
  };

  return (
    <div className={cn("flex flex-col gap-2 text-[12px]", className)}>
      <div className="flex items-center justify-between gap-3">
        <span>Auto-compact at</span>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Auto-compact at"
            disabled={locked || busy || picked !== null}
            className={BUTTON_CLASS}
          >
            {compactLabel(current, autoCompact)}
            <ChevronDown className="size-3 shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {[AUTO_COMPACT_AGENT, ...AUTO_COMPACT_WINDOWS].map((size) => (
              <DropdownMenuItem key={size} onSelect={() => void pick(size)}>
                <span className="flex-1 text-[12px]">{compactLabel(size, autoCompact)}</span>
                {size === AUTO_COMPACT_AGENT ? (
                  <span className="text-[10.5px] text-muted-foreground">Recommended</span>
                ) : null}
                {size === current ? <Check className="size-3.5 shrink-0" /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted-foreground">
          {compactNote(used, picked === null ? autoCompact.at : undefined)}
        </span>
        {locked ? null : (
          <button
            type="button"
            disabled={busy || picked !== null}
            onClick={() => void compact()}
            className={BUTTON_CLASS}
          >
            Compact now
          </button>
        )}
      </div>
    </div>
  );
}
