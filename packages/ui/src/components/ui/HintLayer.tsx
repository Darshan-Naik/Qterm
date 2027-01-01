import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isTouch } from "@/lib/narrow";
import { PortalZoom } from "@/lib/portalZoom";
import { viewportRect } from "@/lib/viewportRect";
import { HINT_LOOK } from "./surfaces";
import { hintedFrom, hintOf, splitHint, type HintText } from "./hint";

const OPEN_MS = 450;
/** Moving along a toolbar, the next one shows at once. */
const WARM_MS = 350;
const GAP = 6;
/** On something wider than this (a row, a path) the hint is by the pointer, not the middle. */
const WIDE = 220;

type Hint = HintText & { rect: DOMRect; x: number; instant: boolean };
type Held = { el: HTMLElement; title: string; hadTitle: boolean; named: boolean; watch: MutationObserver };

const LISTEN = { capture: true, passive: true } as const;
const USES = ["pointerdown", "keydown", "wheel", "focusout"] as const;

/** A page of the browser is drawn over everything in the window, a hint too. */
function underPage(top: number, bottom: number, left: number, right: number): boolean {
  for (const el of document.querySelectorAll<HTMLElement>("[data-native-page]")) {
    const page = viewportRect(el);
    if (top < page.bottom && bottom > page.top && right > page.left && left < page.right) return true;
  }
  return false;
}

/**
 * One tooltip for the whole window: anything with a `title` gets the app's own
 * instead of the system's, which is slow, ignores the theme and can't draw a
 * shortcut. One pointer listener costs less than a tooltip component around
 * each of several hundred buttons.
 *
 * While an element is hinted its `title` is off it, or the system would draw a
 * second one, and is put back as the pointer leaves.
 */
export function HintLayer() {
  const [hint, setHint] = useState<Hint | null>(null);
  const bubble = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // A finger points at nothing it doesn't press.
    if (isTouch()) return;
    let held: Held | null = null;
    let timer = 0;
    let shown = false;
    let closedAt = -WARM_MS;
    // Focus comes back to a button as its menu closes, which isn't asking what
    // the button does. Tabbing to it is.
    let tabbed = false;

    const hide = () => {
      window.clearTimeout(timer);
      if (!shown) return;
      shown = false;
      closedAt = performance.now();
      setHint(null);
    };
    const release = () => {
      if (held) {
        held.watch.disconnect();
        if (held.hadTitle && !held.el.hasAttribute("title")) held.el.title = held.title;
        if (held.named) held.el.removeAttribute("aria-label");
        held = null;
      }
      hide();
    };
    // Used, so its hint goes. With the pointer still on it the title stays off,
    // or the system would draw its own in place of ours.
    const used = () => (held?.el.matches(":hover") ? hide() : release());

    const show = (x: number, instant: boolean) => {
      if (!held?.el.isConnected) return release();
      shown = true;
      const rect = viewportRect(held.el);
      setHint({ ...splitHint(held.title), rect, x: rect.width > WIDE ? x : rect.x + rect.width / 2, instant });
    };

    const take = (el: HTMLElement, x: number) => {
      const title = hintOf(el);
      if (!title || held?.el === el) return;
      release();
      const hadTitle = !!el.title.trim();
      // An icon named only by its title keeps its name while that is gone.
      const named = hadTitle && !el.hasAttribute("aria-label") && !el.textContent?.trim();
      // Drawn again with another title ("Copy" became "Copied").
      const watch = new MutationObserver(() => {
        if (!held) return;
        if (el.title.trim()) {
          held.title = el.title;
          held.hadTitle = true;
          el.removeAttribute("title");
        } else if (held.hadTitle) {
          return;
        } else {
          const next = hintOf(el);
          if (!next) return release();
          held.title = next;
        }
        if (shown) show(x, true);
      });
      held = { el, title, hadTitle, named, watch };
      if (named) el.setAttribute("aria-label", title);
      if (hadTitle) el.removeAttribute("title");
      watch.observe(el, { attributes: true, attributeFilter: ["title", "data-truncate-title"] });
      const warm = performance.now() - closedAt < WARM_MS;
      timer = window.setTimeout(() => show(x, warm), warm ? 0 : OPEN_MS);
    };

    const over = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const inHeld = !!held && event.target instanceof Node && held.el.contains(event.target);
      const el = hintedFrom(event.target);
      if (el && !(inHeld && el.contains(held!.el))) {
        if (event.buttons === 0) take(el, event.clientX);
      } else if (!inHeld) {
        release();
      }
    };
    const focus = (event: FocusEvent) => {
      const el = hintedFrom(event.target);
      if (tabbed && el && el === event.target) take(el, viewportRect(el).x);
    };
    const key = (event: KeyboardEvent) => {
      tabbed = event.key === "Tab";
    };

    const root = document.documentElement;
    document.addEventListener("keydown", key, LISTEN);
    document.addEventListener("pointerover", over, LISTEN);
    document.addEventListener("focusin", focus, LISTEN);
    root.addEventListener("pointerleave", release, LISTEN);
    for (const type of USES) document.addEventListener(type, used, LISTEN);
    window.addEventListener("blur", release);
    return () => {
      release();
      document.removeEventListener("keydown", key, LISTEN);
      document.removeEventListener("pointerover", over, LISTEN);
      document.removeEventListener("focusin", focus, LISTEN);
      root.removeEventListener("pointerleave", release, LISTEN);
      for (const type of USES) document.removeEventListener(type, used, LISTEN);
      window.removeEventListener("blur", release);
    };
  }, []);

  // Placed once its size is known, before it is painted.
  useLayoutEffect(() => {
    const el = bubble.current;
    if (!el || !hint) return;
    const { offsetWidth: width, offsetHeight: height } = el;
    const left = Math.max(GAP, Math.min(hint.x - width / 2, window.innerWidth - width - GAP));
    const below = hint.rect.bottom + GAP;
    const top =
      below + height + GAP > window.innerHeight || underPage(below, below + height, left, left + width)
        ? hint.rect.top - GAP - height
        : below;
    el.style.top = `${Math.max(GAP, top)}px`;
    el.style.left = `${left}px`;
  }, [hint]);

  if (!hint) return null;
  return createPortal(
    <div
      ref={bubble}
      role="tooltip"
      data-instant={hint.instant || undefined}
      className="hint pointer-events-none fixed left-0 top-0 z-[200]"
    >
      <PortalZoom className={`flex w-max max-w-80 items-center gap-2 ${HINT_LOOK}`}>
        <span className="line-clamp-6 min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">{hint.text}</span>
        {hint.keys ? <span className="shrink-0 font-sans text-muted-foreground">{hint.keys}</span> : null}
      </PortalZoom>
    </div>,
    document.body
  );
}
