import { useState } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ChatComposer } from "./ChatComposer";
import { ChatItemView } from "./ChatItemView";
import type { ChatItem, ChatState } from "./types";

export function ChatSidePanel({
  open,
  state,
  disabled,
  onClose,
  onSend,
  onPropose,
}: {
  open: boolean;
  state: ChatState;
  disabled?: boolean;
  onClose: () => void;
  onSend: (text: string) => Promise<void> | void;
  onPropose: (item: ChatItem) => Promise<void> | void;
}) {
  const [mode, setMode] = useState<"lookup" | "propose">("lookup");

  if (!open) return null;

  return (
    <aside className="flex h-full w-[min(100%,20rem)] shrink-0 flex-col border-l border-border/50 bg-background/95">
      <div className="flex items-center gap-2 border-b border-border/40 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-foreground">Side chat</p>
          <p className="text-[11px] text-muted-foreground">Lookup first. Ask before changes.</p>
        </div>
        <Button type="button" size="icon" variant="ghost" className="size-7" onClick={onClose} aria-label="Close side chat">
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="flex gap-1 border-b border-border/40 px-3 py-1.5">
        <ModeChip active={mode === "lookup"} onClick={() => setMode("lookup")} label="Lookup" />
        <ModeChip active={mode === "propose"} onClick={() => setMode("propose")} label="Propose" />
      </div>
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
        {state.items.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">
            Ask a question without crowding the main thread. Propose sends an ask-before-change card.
          </p>
        ) : null}
        {state.items.map((item) => (
          <div key={item.id} className="space-y-1">
            <ChatItemView item={item} disabled />
            {item.kind === "assistant" && item.text ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 gap-1 px-2 text-[11px] text-muted-foreground"
                disabled={disabled}
                onClick={() => void onPropose(item)}
              >
                <ArrowUpRight className="size-3" />
                Ask to apply
              </Button>
            ) : null}
          </div>
        ))}
      </div>
      <ChatComposer
        disabled={disabled}
        working={state.working}
        activity={state.activity}
        onSend={async (text) => {
          if (mode === "propose") {
            await onPropose({
              kind: "assistant",
              id: "draft",
              text,
              summary: text,
            });
            return;
          }
          await onSend(text);
        }}
      />
    </aside>
  );
}

function ModeChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-md px-2 py-1 text-[11px]",
        active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/50"
      )}
    >
      {label}
    </button>
  );
}
