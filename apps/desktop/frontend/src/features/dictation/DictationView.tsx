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
 * Animated SVG voice ring: concentric audio-reactive pulse rings while
 * listening, and a smooth spinning/breathing arc while starting or finishing.
 */
function DictationRing({ listening }: { listening: boolean }) {
  const outerRef = useRef<SVGCircleElement>(null);
  const midRef = useRef<SVGCircleElement>(null);
  const coreRef = useRef<SVGCircleElement>(null);

  useEffect(() => {
    if (!listening) return;
    let frame = 0;
    let smooth = 0;
    const tick = (t: number) => {
      const target = Math.max(0, Math.min(1, getDictationLevel()));
      smooth += (target - smooth) * 0.25;
      const breath = (Math.sin(t * 0.0045) + 1) * 0.5;
      const energy = Math.min(1, smooth * 0.9 + breath * 0.14);

      if (outerRef.current) {
        outerRef.current.setAttribute("r", (11.5 + energy * 7).toFixed(2));
        outerRef.current.setAttribute("stroke-opacity", (0.14 + energy * 0.34).toFixed(3));
        outerRef.current.setAttribute("fill-opacity", (0.04 + energy * 0.1).toFixed(3));
      }
      if (midRef.current) {
        midRef.current.setAttribute("r", (8 + energy * 4.5).toFixed(2));
        midRef.current.setAttribute("stroke-opacity", (0.28 + energy * 0.52).toFixed(3));
      }
      if (coreRef.current) {
        coreRef.current.setAttribute("r", (3.6 + energy * 1.4).toFixed(2));
      }

      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [listening]);

  return (
    <div
      className="relative flex size-10 shrink-0 items-center justify-center self-start"
      aria-hidden
    >
      <svg viewBox="0 0 40 40" className="size-10 overflow-visible">
        {listening ? (
          <>
            <circle
              ref={outerRef}
              cx="20"
              cy="20"
              r="12.5"
              fill="var(--color-status-waiting)"
              fillOpacity="0.06"
              stroke="var(--color-status-waiting)"
              strokeWidth="1.25"
              strokeOpacity="0.22"
            />
            <circle
              ref={midRef}
              cx="20"
              cy="20"
              r="8.5"
              fill="none"
              stroke="var(--color-status-waiting)"
              strokeWidth="1.5"
              strokeOpacity="0.4"
            />
            <circle
              ref={coreRef}
              cx="20"
              cy="20"
              r="3.8"
              fill="var(--color-status-waiting)"
            />
          </>
        ) : (
          <>
            <circle
              cx="20"
              cy="20"
              r="12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeOpacity="0.16"
            />
            <g className="origin-center animate-spin" style={{ animationDuration: "1.1s" }}>
              <circle
                cx="20"
                cy="20"
                r="12"
                fill="none"
                stroke="var(--color-status-waiting)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray="28 48"
              />
            </g>
            <circle
              cx="20"
              cy="20"
              r="3.5"
              fill="var(--color-status-waiting)"
              className="animate-pulse"
              fillOpacity="0.75"
            />
          </>
        )}
      </svg>
    </div>
  );
}

/**
 * Audio-reactive ring, live spoken words, and finish/discard controls.
 * Shown in the floating pill for non-chat targets, or inline inside the chat
 * composer in place of its textarea while dictating into it.
 */
export function DictationView({ phase, text, before, className }: DictationViewProps) {
  const listening = phase === "listening";
  const status = phase === "starting" ? "Starting…" : listening ? "Listening" : "Finishing…";
  const lead = before?.trim();

  return (
    <div role="status" aria-live="polite" className={cn("flex items-center gap-3", className)}>
      <DictationRing listening={listening} />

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
