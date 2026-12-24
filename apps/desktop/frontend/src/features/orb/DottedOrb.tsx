import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ThinkingOrb, type OrbSize } from "thinking-orbs";
import { cn } from "@/lib/utils";
import { motionPlayback, useMotionLevel } from "@/lib/motion";
import { isRootDark, subscribeRootAttrs } from "@/lib/rootAttrs";
import type { AgentOrbProps } from "./agentOrbProps";
import { cssColorToRgb } from "./orbTint";

const useRootDark = () => useSyncExternalStore(subscribeRootAttrs, isRootDark, isRootDark);

// The thought-orbs ship hand-tuned sizes. Draw the nearest one at or above
// the slot and let CSS shrink it, so every slot stays crisp.
const presetFor = (size: number): OrbSize => (size <= 20 ? 20 : size <= 32 ? 32 : 64);

/** The canvas thought-orbs: connecting, searching, working. */
export function DottedOrb({ look, size = 16, color, className, label }: AgentOrbProps) {
  const { speed, frozen } = motionPlayback(useMotionLevel());
  const dark = useRootDark();
  const hostRef = useRef<HTMLSpanElement>(null);
  const [tint, setTint] = useState<string>();

  // Re-read on theme change too: the tokens differ per theme.
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (host) setTint(cssColorToRgb(getComputedStyle(host).color));
  }, [dark, color, className]);

  const style: CSSProperties | undefined = color ? { color } : undefined;
  return (
    <span ref={hostRef} className={cn("inline-flex shrink-0", className)} style={style}>
      <ThinkingOrb
        state={"dotted" in look ? look.dotted : "working"}
        size={presetFor(size)}
        style={{ width: size, height: size }}
        // Pinned rather than auto: spares every orb its own document observer.
        theme={dark ? "dark" : "light"}
        color={tint}
        dots={look.density ?? 1}
        speed={speed}
        paused={look.still || frozen}
        aria-label={label}
      />
    </span>
  );
}
