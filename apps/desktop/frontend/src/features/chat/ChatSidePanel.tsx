import { useEffect, useRef } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChatComposer } from "./ChatComposer";
import { ChatItemView } from "./ChatItemView";
import type { ChatItem, ChatState } from "./types";

export function ChatSidePanel({
  open,
  sessionKey,
  state,
  disabled,
  onClose,
  onSend,
  onInterrupt,
  onPropose,
}: {
  open: boolean;
  sessionKey?: string;
  state: ChatState;
  disabled?: boolean;
  onClose: () => void;
  onSend: (text: string) => Promise<void> | void;
  onInterrupt?: () => void;
  onPropose: (item: ChatItem) => Promise<void> | void;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [open, state.items.length, state.working, state.error]);

  if (!open) return null;

  return (
    <aside className="flex h-full w-[min(45%,22rem)] min-w-[16rem] shrink-0 flex-col border-l border-border/60 bg-sidebar/95">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium text-foreground">Side chat</p>
          <p className="truncate text-[11px] text-muted-foreground">
            Doesn’t affect the main conversation
          </p>
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          onClick={onClose}
          aria-label="Close side chat"
        >
          <X className="size-3.5" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
        {state.items.length === 0 && !state.error ? (
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            Ask a quick side question without cluttering the main thread.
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
                className="h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                disabled={disabled}
                onClick={() => {
                  void Promise.resolve(onPropose(item)).catch((e) =>
                    toast.error(String((e as { message?: string })?.message || e || "Could not propose change"))
                  );
                }}
              >
                <ArrowUpRight className="size-3" />
                Propose to main chat
              </Button>
            ) : null}
          </div>
        ))}
        {state.error ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-[12px] break-words text-destructive">
            {state.error}
          </div>
        ) : null}
        <div ref={bottomRef} />
      </div>

      <div className="p-2.5 pt-1">
        <ChatComposer
          compact
          sessionKey={sessionKey}
          disabled={disabled}
          working={state.working}
          activity={state.activity}
          placeholder="Ask a side question…"
          onSend={onSend}
          onInterrupt={onInterrupt}
        />
      </div>
    </aside>
  );
}
