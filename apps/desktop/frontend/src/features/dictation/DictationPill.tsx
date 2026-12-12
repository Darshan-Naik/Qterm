import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cancelDictation, getDictationLevel, toggleDictation, useDictation } from "./dictation";

export function DictationPill() {
  const { phase, text } = useDictation();
  const ringRef = useRef<HTMLSpanElement>(null);
  const active = phase !== "idle";

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancelDictation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);

  useEffect(() => {
    if (phase !== "listening") return;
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
  }, [phase]);

  if (!active) return null;

  const listening = phase === "listening";
  const status = phase === "starting" ? "Starting…" : listening ? "Listening" : "Finishing…";

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-10 z-[120] flex justify-center px-6">
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto flex min-w-[300px] max-w-[640px] items-center gap-3 rounded-2xl border border-border/70 bg-popover py-2 pl-2 pr-3 text-popover-foreground shadow-lg"
      >
        <div
          className="relative flex h-10 w-10 shrink-0 items-center justify-center self-start"
          aria-hidden
        >
          <span
            ref={ringRef}
            className="absolute inset-0 rounded-full bg-foreground/25 will-change-transform"
          />
          <span
            className={`relative size-2 rounded-full bg-foreground ${
              listening ? "animate-pulse" : ""
            }`}
          />
        </div>
        <div className="min-w-0 flex-1 py-0.5">
          <div className="text-[11px] text-muted-foreground">{status}</div>
          {text ? (
            <div className="mt-0.5 max-h-32 overflow-y-auto text-[13px] leading-relaxed">{text}</div>
          ) : (
            <div className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground/70">
              {listening ? "Say something…" : "\u00a0"}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2 self-start pt-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-muted-foreground"
            onClick={cancelDictation}
          >
            Cancel
          </Button>
          {listening ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-7 px-2.5"
              onClick={() => void toggleDictation()}
            >
              Done
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
