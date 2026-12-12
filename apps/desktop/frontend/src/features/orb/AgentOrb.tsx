import { memo, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ThinkingOrb, type OrbSize } from "thinking-orbs";
import { cn } from "@/lib/utils";
import { motionPlayback, useMotionLevel } from "@/lib/motion";
import { isRootDark, subscribeRootAttrs } from "@/lib/rootAttrs";
import { orbStateName, type AgentOrbLook } from "./agentOrbLook";
import { cssColorToRgb } from "./orbTint";
import { Orb, type OrbLook } from "./Orb";
import { useExtensionOrbImage } from "./useExtensionOrbImages";

export type AgentOrbProps = {
  look: AgentOrbLook;
  /** px. Tuned at 20, reads fine down to ~12. */
  size?: number;
  /** Tint. Omit to take the host's text colour. */
  color?: string;
  className?: string;
  label?: string;
};

const useRootDark = () => useSyncExternalStore(subscribeRootAttrs, isRootDark, isRootDark);

/**
 * Animated activity orb. Both families draw in the host's text colour, so a
 * caller tints with `color` (a project colour, a status token). Follows the
 * Motion setting: reduced halves the speed, off holds it still. Off-screen
 * orbs stop their frame loops.
 */
export const AgentOrb = memo(function AgentOrb(props: AgentOrbProps) {
  const state = orbStateName(props.look);
  const image = useExtensionOrbImage(state);
  if (image) {
    const { size = 16, className, color, label } = props;
    return (
      <span className={cn("inline-flex shrink-0", className)} style={color ? { color } : undefined} data-orb-state={state}>
        <img src={image} alt={label ?? ""} draggable={false} style={{ width: size, height: size }} />
      </span>
    );
  }
  return "dotted" in props.look ? <DottedOrb {...props} /> : <SvgOrb {...props} />;
});

function SvgOrb({ look, size = 16, color, className, label }: AgentOrbProps) {
  const { speed, frozen } = motionPlayback(useMotionLevel());
  const { still, density, ...orbLook } = look;
  return (
    <span className={cn("inline-flex shrink-0", className)} style={color ? { color } : undefined}>
      <Orb
        {...(orbLook as OrbLook)}
        density={density}
        size={size}
        speed={speed}
        paused={still || frozen}
        label={label}
      />
    </span>
  );
}

// The thought-orbs ship hand-tuned sizes. Draw the nearest one at or above
// the slot and let CSS shrink it, so every slot stays crisp.
const presetFor = (size: number): OrbSize => (size <= 20 ? 20 : size <= 32 ? 32 : 64);

function DottedOrb({ look, size = 16, color, className, label }: AgentOrbProps) {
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
