import { isNarrow, NARROW_MAX_PX } from "@/lib/narrow";
import { settleSidebars } from "@/lib/sidebars";
import { applyUiZoom, uiStore } from "@/store/ui";

/** Less than this is the browser's own bars coming and going, not a keyboard. */
const KEYBOARD_PX = 80;

/**
 * Keeps <html> saying whether the page is a phone's (lib/narrow), and the page
 * above the keyboard on the screen. Android makes the page shorter for that by
 * itself (interactive-widget in the HTML); iOS lays the keyboard over it and
 * slides the page up, so there it is given the height that is left.
 */
export function followNarrow(): () => void {
  const root = document.documentElement;
  const media = window.matchMedia(`(max-width: ${NARROW_MAX_PX}px)`);
  const view = window.visualViewport;
  let raf = 0;

  const fit = () => {
    raf = 0;
    if (!view) return;
    // Zoomed in with two fingers it is smaller too, with no keyboard there.
    const keyboard = isNarrow() && view.scale < 1.01 && window.innerHeight - view.height > KEYBOARD_PX;
    root.toggleAttribute("data-keyboard", keyboard);
    if (!keyboard) return void root.style.removeProperty("--above-keyboard");
    root.style.setProperty("--above-keyboard", `${Math.round(view.height)}px`);
    if (view.offsetTop > 0) window.scrollTo(0, 0);
  };
  const resized = () => {
    raf ||= requestAnimationFrame(fit);
  };
  const apply = () => {
    root.toggleAttribute("data-narrow", media.matches);
    applyUiZoom(uiStore.get().uiZoom);
    settleSidebars();
    resized();
  };

  apply();
  media.addEventListener("change", apply);
  view?.addEventListener("resize", resized);
  view?.addEventListener("scroll", resized);
  return () => {
    cancelAnimationFrame(raf);
    media.removeEventListener("change", apply);
    view?.removeEventListener("resize", resized);
    view?.removeEventListener("scroll", resized);
  };
}
