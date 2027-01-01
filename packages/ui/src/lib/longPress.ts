/** Android opens a context menu about here by itself; this waits a little longer, so as not to open a second. */
const HOLD_MS = 560;
const MOVED_PX = 10;

/**
 * Holding a finger on something opens its context menu. Safari on a phone never
 * says so by itself, so there the event every menu waits for is raised here.
 */
export function followLongPress() {
  let timer = 0;
  let held: Element | null = null;
  let from = { x: 0, y: 0 };
  let opened = false;
  const stop = () => window.clearTimeout(timer);
  // The menus time a press themselves too, and the one around the row would open as well.
  const letGo = () => {
    held?.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerType: "touch" }));
    held = null;
  };
  const on = <K extends keyof WindowEventMap>(type: K, hear: (e: WindowEventMap[K]) => void, passive = true) =>
    window.addEventListener(type, hear, { capture: true, passive });

  on("pointerdown", (e) => {
    stop();
    opened = false;
    held = null;
    if (e.pointerType !== "touch" || !e.isPrimary || !(e.target instanceof Element)) return;
    const { target, clientX, clientY } = e;
    held = target;
    from = { x: clientX, y: clientY };
    timer = window.setTimeout(() => {
      if (!target.isConnected) return;
      letGo();
      // Nothing took it: nothing of ours opened, and the press goes on as it was.
      opened = !target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX, clientY }));
    }, HOLD_MS);
  });
  on("pointermove", (e) => {
    if (held && Math.hypot(e.clientX - from.x, e.clientY - from.y) > MOVED_PX) stop();
  });
  on("pointerup", stop);
  on("pointercancel", stop);
  on("contextmenu", () => {
    stop();
    letGo();
  });
  // Letting go isn't a tap on what was held.
  on(
    "click",
    (e) => {
      if (!opened) return;
      opened = false;
      e.preventDefault();
      e.stopPropagation();
    },
    false
  );
}
