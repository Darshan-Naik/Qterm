import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toggleDictation, useDictatingInto } from "@/features/dictation";
import { cn } from "@/lib/utils";

export function ChatComposer({
  disabled,
  working,
  canRetry,
  suggestion,
  activity,
  onSend,
  onInterrupt,
  onRetry,
}: {
  disabled?: boolean;
  working?: boolean;
  canRetry?: boolean;
  suggestion?: string;
  activity?: string;
  onSend: (text: string) => Promise<void> | void;
  onInterrupt?: () => void;
  onRetry?: () => void;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const dictating = useDictatingInto(areaRef);

  const submit = async () => {
    const next = text.trim();
    if (!next || disabled || sending || working) return;
    setSending(true);
    try {
      await onSend(next);
      setText("");
    } finally {
      setSending(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
    if (e.key === "Escape" && working && onInterrupt) {
      e.preventDefault();
      onInterrupt();
    }
  };

  return (
    <form onSubmit={onSubmit} className="border-t border-border/50 bg-background/80 p-3 backdrop-blur-sm">
      {suggestion && !text ? (
        <button
          type="button"
          className="mb-2 max-w-full truncate rounded-md bg-muted/40 px-2 py-1 text-left text-[12px] text-muted-foreground hover:bg-muted/60"
          onClick={() => setText(suggestion)}
        >
          {suggestion}
        </button>
      ) : null}
      {working && activity ? (
        <p className="mb-2 text-[11px] capitalize text-muted-foreground">{activity.replaceAll("_", " ")}…</p>
      ) : null}
      <div className="flex items-end gap-2">
        <textarea
          ref={areaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={disabled || sending}
          rows={2}
          placeholder={disabled ? "This session is managed" : "Message the agent…"}
          className={cn(
            "min-h-[44px] flex-1 resize-none rounded-xl border border-border/60 bg-muted/20 px-3 py-2 text-[13px] outline-none",
            "placeholder:text-muted-foreground/70 focus:border-primary/40",
            (disabled || sending) && "opacity-60",
            dictating && "border-primary/50",
          )}
        />
        {working && onInterrupt ? (
          <Button type="button" variant="outline" size="sm" className="h-9" onClick={onInterrupt}>
            Stop
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant={dictating ? "secondary" : "outline"}
              size="sm"
              className="h-9 w-9 px-0"
              disabled={disabled || sending}
              title="Dictation"
              aria-label="Dictation"
              onClick={() => void toggleDictation(areaRef.current)}
            >
              <Mic className="h-4 w-4" />
            </Button>
            {canRetry && onRetry ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                disabled={disabled || sending}
                onClick={() => onRetry()}
              >
                Retry
              </Button>
            ) : null}
            <Button type="submit" size="sm" className="h-9" disabled={disabled || sending || !text.trim()}>
              Send
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
