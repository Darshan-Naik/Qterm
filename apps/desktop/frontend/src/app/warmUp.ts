import { useEffect } from "react";
import { uiStore } from "@/store/ui";
import { partWarmUps } from "./lazyParts";
import { scheduleWarmUp, type WarmUpPiece } from "./warmUpSchedule";

// The first terminal costs far more than the next ones: a chunk loaded, a GPU
// context made, code run for the first time; the first palette or Settings waits
// for its chunk. That is done here instead, once
// the window has painted and nobody is doing anything: one small piece per idle
// moment, and none while the user types, clicks or scrolls.

const INPUT = ["keydown", "pointerdown", "wheel"] as const;

type WarmUp = { pieces: WarmUpPiece[]; dispose: () => void };

/** The pieces of one that has to be loaded before it is known what they are. */
function loaded(steps: number, load: () => Promise<WarmUp>): WarmUp {
  let it: WarmUp | null = null;
  return {
    pieces: [
      async (guard) => {
        const next = await load();
        if (guard.interrupted) return false;
        it = next;
      },
      ...Array.from({ length: steps }, (_, i): WarmUpPiece => (guard) => it?.pieces[i]?.(guard)),
    ],
    dispose: () => it?.dispose(),
  };
}

// No requestIdleCallback in the window's WebKit: a frame's work is let through first.
function whenIdle(fn: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(() => fn());
    return () => cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 50);
  return () => window.clearTimeout(id);
}

function warmUp(): () => void {
  const parts = [
    loaded(3, () =>
      import("@/features/terminal/sessionTerminals").then((m) => m.terminalWarmUp(uiStore.get().fontSize)),
    ),
    loaded(3, () => import("@/lib/monaco/warmUp").then((m) => m.editorWarmUp())),
  ];
  let onInput = () => {};
  const handle = scheduleWarmUp(
    // Dialogs and pages last: they are only code to load.
    [...parts.flatMap((p) => p.pieces), ...partWarmUps],
    {
      now: () => performance.now(),
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (id) => window.clearTimeout(id),
      whenIdle,
      onDone: () => {
        for (const name of INPUT) window.removeEventListener(name, onInput, true);
        for (const part of parts) part.dispose();
      },
    },
  );
  onInput = handle.activity;
  for (const name of INPUT) window.addEventListener(name, onInput, { capture: true, passive: true });
  return handle.cancel;
}

export function useWarmUp(ready: boolean) {
  useEffect(() => (ready ? warmUp() : undefined), [ready]);
}
