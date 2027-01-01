import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MODE_FRAMES, paintFrame, resolvePreset, type OrbSize } from "thinking-orbs/engine";
import { createCanvasFitter, fitCanvas } from "@/lib/canvasFit";
import { motionPlayback, useMotionLevel } from "@/lib/motion";
import { useRootDark } from "@/lib/rootAttrs";
import { cancelSlowFrame, requestSlowFrame } from "@/lib/slowFrames";
import type { DottedLook } from "./agentOrbLook";
import { cssColorToRgb } from "./orbTint";

// The thought-orbs are tuned by hand at these sizes. The nearest one at or
// above the slot is drawn, scaled to it.
const presetFor = (size: number): OrbSize => (size <= 20 ? 20 : size <= 32 ? 32 : 64);

/** The canvas thought-orbs: connecting, searching, working. `color` only says when to read the tint again. */
export function DottedOrb({ look, size, color, label }: { look: DottedLook; size: number; color?: string; label?: string }) {
  const { speed, frozen } = motionPlayback(useMotionLevel());
  const dark = useRootDark();
  const ref = useRef<HTMLCanvasElement>(null);
  const [tint, setTint] = useState<ReturnType<typeof cssColorToRgb>>();
  const paused = look.still || frozen;

  // Read again on a theme change too: the tokens differ per theme.
  useLayoutEffect(() => {
    if (ref.current) setTint(cssColorToRgb(getComputedStyle(ref.current).color));
  }, [dark, color]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const preset = presetFor(size);
    const { mode, speed: tuned, opts } = resolvePreset(look.dotted, preset);
    // One that holds still isn't fitted again, so it has pixels to spare.
    fitCanvas(canvas, paused ? size * 2 : size);
    const fit = createCanvasFitter(canvas);
    const draw = (now: number) => {
      const k = canvas.width / preset;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, preset, preset);
      paintFrame(ctx, MODE_FRAMES[mode](preset, (now / 1000) * tuned * speed, opts), dark, tint);
    };
    draw(performance.now());
    if (paused) return;
    // On screen only. The browser gives a hidden window no frames.
    const loop = (now: number) => {
      fit();
      draw(now);
      requestSlowFrame(loop);
    };
    const seen = new IntersectionObserver((entries) => {
      cancelSlowFrame(loop);
      if (entries[entries.length - 1].isIntersecting) requestSlowFrame(loop);
    });
    seen.observe(canvas);
    return () => {
      seen.disconnect();
      cancelSlowFrame(loop);
    };
  }, [look.dotted, size, dark, speed, paused, tint]);

  return (
    <canvas
      ref={ref}
      style={{ width: size, height: size }}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    />
  );
}
