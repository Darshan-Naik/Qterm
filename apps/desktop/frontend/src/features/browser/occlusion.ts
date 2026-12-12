// A native page view always draws above the app's HTML, so anything that
// should float over it (a dialog, a menu, a toast) has to make it step
// aside. This tracks those floating layers and tells page hosts to check
// whether one overlaps them.

const FLOATING = [
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  "[data-radix-popper-content-wrapper]",
  "[data-sonner-toast]",
  "[data-native-occluder]",
].join(", ");

const listeners = new Set<() => void>();
let observer: MutationObserver | null = null;
let toastObserver: MutationObserver | null = null;

/** Tell page hosts a floating layer appeared or went away. */
export function notifyOcclusionChange() {
  for (const fn of listeners) fn();
}

function watchToasts() {
  if (toastObserver) return;
  const toaster = document.querySelector("section[aria-label*='Notifications']");
  if (!toaster) return;
  toastObserver = new MutationObserver(notifyOcclusionChange);
  toastObserver.observe(toaster, { childList: true, subtree: true });
}

function start() {
  if (observer) return;
  // Portals mount as children of <body>; nothing deeper needs watching.
  observer = new MutationObserver(() => {
    watchToasts();
    notifyOcclusionChange();
  });
  observer.observe(document.body, { childList: true });
  watchToasts();
}

export function subscribeOcclusion(fn: () => void): () => void {
  start();
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) {
      observer?.disconnect();
      toastObserver?.disconnect();
      observer = null;
      toastObserver = null;
    }
  };
}

/** Whether a floating layer overlaps rect (viewport px). */
export function isOccluded(rect: DOMRect, host: Element): boolean {
  for (const el of document.querySelectorAll(FLOATING)) {
    if (host.contains(el)) continue;
    // Tooltips are tiny and brief; hiding the page for one would flicker.
    if (el.matches("[data-radix-popper-content-wrapper]") && el.querySelector('[role="tooltip"]')) {
      continue;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (r.right > rect.left && r.left < rect.right && r.bottom > rect.top && r.top < rect.bottom) {
      return true;
    }
  }
  return false;
}
