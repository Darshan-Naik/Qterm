import { X } from "lucide-react";
import { TerminalView } from "@/features/terminal/TerminalView";

/** The installer or sign-in running for an agent, to watch and answer. */
export function SetupTerminal({ sessionId, title, onClose }: { sessionId: string; title: string; onClose: () => void }) {
  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-border/60" data-setup-terminal="">
      <div className="flex items-center justify-between border-b border-border/50 bg-card/40 py-1 pl-3 pr-1.5 text-[11.5px] text-muted-foreground">
        <span className="truncate">{title}</span>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="flex size-6 items-center justify-center rounded-md transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="h-52">
        <TerminalView sessionId={sessionId} paneId="setup" />
      </div>
    </div>
  );
}
