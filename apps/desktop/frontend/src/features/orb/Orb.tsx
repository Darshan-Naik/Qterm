import { useEffect, useRef } from "react";
import { mountOrb, type OrbLook, type OrbOptions } from "./orbCore";

export type { OrbLook, OrbOptions };

type OrbProps = OrbOptions & { paused?: boolean; className?: string };

/**
 * The SVG activity orb. Draws in the text colour, so `color` / `text-*`
 * tint it; tuned to read at 20px. `paused` holds it on its frame, and it
 * holds still under prefers-reduced-motion.
 */
export function Orb({
  state,
  variant,
  size = 20,
  speed = 1,
  paused = false,
  label,
  shape,
  render,
  density,
  dotSize,
  tilt,
  direction,
  className,
}: OrbProps) {
  const ref = useRef<SVGSVGElement>(null);
  const orb = useRef<ReturnType<typeof mountOrb> | null>(null);
  useEffect(() => {
    // Destructuring split state from variant, so the pair is re-asserted here.
    const o = (orb.current = mountOrb(ref.current!, {
      state,
      variant,
      size,
      speed,
      label,
      shape,
      render,
      density,
      dotSize,
      tilt,
      direction,
    } as OrbOptions));
    return o.destroy;
  }, [state, variant, size, speed, label, shape, render, density, dotSize, tilt, direction]);
  // After the mount above, so a remounted orb comes back paused if it should be.
  useEffect(() => {
    if (paused) orb.current!.pause();
    else orb.current!.play();
  }, [paused, state, variant, size, speed, label, shape, render, density, dotSize, tilt, direction]);
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  return (
    <svg
      ref={ref}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="currentColor"
      className={className}
      {...a11y}
    />
  );
}
