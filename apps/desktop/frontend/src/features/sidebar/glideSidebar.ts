import { transitionIn } from "@/lib/viewTransition";

/**
 * Changes the sidebar's list in one movement: rows that stay glide to their
 * new place, the rest fade. For what is asked for away from the list (its
 * menu) as well as on it.
 */
export function glideSidebar(update: () => void): void {
  void transitionIn(document.querySelector<HTMLElement>("[data-sidebar-sessions] [data-vt-scope]"), update);
}
