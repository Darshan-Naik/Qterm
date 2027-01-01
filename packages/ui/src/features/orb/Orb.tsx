import { useEffect, useRef } from "react";
import { mountOrb, type OrbLook, type OrbOptions } from "./orbCore";

export type { OrbLook, OrbOptions };

type OrbProps = OrbLook & Pick<OrbOptions, "size" | "speed" | "label"> & { paused?: boolean };

/**
 * One orb of dots, in the text colour; tuned to read at 20px. One that moves is
 * drawn on a canvas, which is cheap to redraw; one that holds still (`paused`,
 * or done, which has come to rest) in an svg, which costs nothing at rest and
 * follows its tint by itself.
 */
export function Orb({ state, variant, size = 20, speed = 1, paused = false, label }: OrbProps) {
  const ref = useRef<SVGSVGElement & HTMLCanvasElement>(null);
  const moves = !paused && !(state === "idle" && variant === "done");
  useEffect(() => {
    // Destructuring split state from variant, so the pair is re-asserted here.
    const orb = mountOrb(ref.current!, { state, variant, size, speed, label } as OrbOptions);
    if (!moves) orb.pause();
    return orb.destroy;
  }, [state, variant, size, speed, label, moves]);
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  if (moves) return <canvas ref={ref} style={{ width: size, height: size }} {...a11y} />;
  return <svg ref={ref} width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="currentColor" {...a11y} />;
}
