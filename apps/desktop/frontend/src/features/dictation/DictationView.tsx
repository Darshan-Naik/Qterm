import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import {
  getDictationLevel,
  toggleDictation,
  type DictationState,
} from "./dictation";

type DictationViewProps = {
  phase: Exclude<DictationState["phase"], "idle">;
  text: string;
  /** Existing draft in the composer shown ahead of the live spoken words. */
  before?: string;
  className?: string;
};

/**
 * Audio-reactive ring, live spoken words, and finish/discard controls.
 * Shown in the floating pill for non-chat targets, or inline inside the chat
 * composer in place of its textarea while dictating into it.
 */
export function DictationView({ phase, text, before, className }: DictationViewProps) {
  const ringRef = useRef<HTMLSpanElement>(null);
  const listening = phase === "listening";
  const status = phase === "starting" ? "Starting…" : listening ? "Listening" : "Finishing…";
  const lead = before?.trim();

  useEffect(() => {
    if (!listening) return;
    let frame = 0;
    const tick = () => {
      const ring = ringRef.current;
      const level = getDictationLevel();
      if (ring) {
        const scale = 1 + level * 0.35;
        ring.style.transform = `scale(${scale})`;
        ring.style.opacity = String(0.35 + level * 0.55);
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [listening]);

  return (
    <div role="status" aria-live="polite" className={cn("flex items-center gap-3", className)}>
      <div
        className="relative flex size-10 shrink-0 items-center justify-center self-start"
        aria-hidden
      >
        <span
          ref={ringRef}
          className="absolute inset-0 rounded-full bg-foreground/25 will-change-transform"
        />
        <span
          className={cn(
            "relative size-2 rounded-full bg-foreground",
            listening && "animate-pulse"
          )}
        />
      </div>

      <div className="min-w-0 flex-1 py-0.5">
        <div className="text-[11px] text-muted-foreground">{status}</div>
        <div className="mt-0.5 max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-[13px] leading-relaxed">
          {lead ? <span className="text-muted-foreground">{lead} </span> : null}
          {text ? (
            text
          ) : (
            <span className="text-muted-foreground/70">
              {listening ? "Say something…" : "\u00a0"}
            </span>
          )}
        </div>
      </div>

      {listening ? (
        <div className="flex shrink-0 items-center gap-2 self-start pt-1.5">
          <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Kbd>Esc</Kbd> to discard
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 px-2.5"
            onClick={(event) => {
              event.stopPropagation();
              void toggleDictation();
            }}
          >
            Done
          </Button>
        </div>
      ) : null}
    </div>
  );
}
