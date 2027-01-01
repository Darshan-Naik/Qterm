import { useLayoutEffect, useRef } from "react";
import { BrowserHideView, BrowserShowView } from "../../../wailsjs/go/main/App";
import { isOccluded, subscribeOcclusion } from "./occlusion";
import { viewportRect } from "@/lib/viewportRect";
import { captureTabSnapshot, isTabSnapshotFresh } from "./snapshot";

const FREEZE_SNAPSHOT_TIMEOUT_MS = 180;

const waitFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const waitMs = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

type PendingHide = { tabId: string; cancelled: boolean };

// Coordinates same-pane browser tab switches across unmount/mount within a
// single React commit: when the outgoing tab unmounts, its hide waits one
// microtask so the incoming live browser tab in the same pane can call
// BrowserShowView first (which shows the new page and hides the old one in one
// native main-thread pass). If no live browser tab replaces it, the microtask
// hides the outgoing page immediately before paint.
const pendingHideByPane = new Map<string, PendingHide>();

function cancelPendingHide(paneId: string) {
  if (!paneId) return;
  const pending = pendingHideByPane.get(paneId);
  if (pending) {
    pending.cancelled = true;
    pendingHideByPane.delete(paneId);
  }
}

function schedulePaneHide(paneId: string, tabId: string) {
  if (!paneId) {
    BrowserHideView(tabId).catch(() => {});
    return;
  }
  const prev = pendingHideByPane.get(paneId);
  if (prev) {
    prev.cancelled = true;
    pendingHideByPane.delete(paneId);
    if (prev.tabId !== tabId) BrowserHideView(prev.tabId).catch(() => {});
  }
  const entry: PendingHide = { tabId, cancelled: false };
  pendingHideByPane.set(paneId, entry);
  queueMicrotask(() => {
    if (entry.cancelled) return;
    if (pendingHideByPane.get(paneId) === entry) pendingHideByPane.delete(paneId);
    BrowserHideView(tabId).catch(() => {});
  });
}

/**
 * Keep a tab's native page laid exactly over `host`.
 *
 * The rectangle is measured at most once per animation frame and sent only
 * when it changed, so dragging the panel edge costs one small call per frame.
 * The page hides whenever the host has no size (panel closed, zen mode), the
 * window is hidden, the app isn't showing the workspace, or a dialog, menu or
 * toast overlaps it. When hiding for an overlay or drawing surface, a fresh
 * snapshot is painted underneath first so the page never flashes blank.
 */
export function useNativePageView(
  host: React.RefObject<HTMLElement | null>,
  tabId: string | null,
  enabled: boolean,
  frozen = false,
  paneId = ""
) {
  const tabRef = useRef(tabId);
  const enabledRef = useRef(enabled);
  const frozenRef = useRef(frozen);
  const paneRef = useRef(paneId);
  const lastRef = useRef("");
  const measureRef = useRef<() => void>(() => {});
  tabRef.current = tabId;
  enabledRef.current = enabled;
  frozenRef.current = frozen;
  paneRef.current = paneId;

  useLayoutEffect(() => {
    const el = host.current;
    // Behind another tab there is nothing to follow.
    if (!el || !enabled) return;
    let raf = 0;
    let follow = 0;
    let shownTab: string | null = null;
    let hideGen = 0;

    const hideNow = () => {
      if (shownTab) BrowserHideView(shownTab).catch(() => {});
      shownTab = null;
    };

    const freezeAndHide = (id: string) => {
      const token = ++hideGen;
      lastRef.current = "hiding";
      void (async () => {
        if (!isTabSnapshotFresh(id)) {
          await Promise.race([captureTabSnapshot(id), waitMs(FREEZE_SNAPSHOT_TIMEOUT_MS)]);
        }
        // Let React commit the updated <img> snapshot before stepping the native view aside.
        await waitFrame();
        if (hideGen !== token) return;
        lastRef.current = "hidden";
        hideNow();
      })();
    };

    const measure = () => {
      raf = 0;
      const id = tabRef.current;
      const pid = paneRef.current;
      const rect = el.getBoundingClientRect();
      const hostReady =
        !!id &&
        enabledRef.current &&
        document.visibilityState === "visible" &&
        rect.width >= 2 &&
        rect.height >= 2;
      const occluded = hostReady && isOccluded(rect, el);
      const shouldFreeze = hostReady && (occluded || frozenRef.current);
      const visible = hostReady && !shouldFreeze;

      if (!visible || !id) {
        if (shouldFreeze && id && shownTab === id) {
          if (lastRef.current !== "hidden" && lastRef.current !== "hiding") {
            freezeAndHide(id);
          }
          return;
        }
        hideGen += 1;
        if (lastRef.current !== "hidden") {
          lastRef.current = "hidden";
          hideNow();
        }
        return;
      }

      hideGen += 1;
      const shown = viewportRect(el);
      const x = Math.round(shown.left);
      const y = Math.round(shown.top);
      const w = Math.round(shown.width);
      const h = Math.round(shown.height);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const key = `${pid}:${id}:${x},${y},${w},${h}:${vw}x${vh}`;
      if (key === lastRef.current) return;
      const prevTab = shownTab;
      lastRef.current = key;
      shownTab = id;
      cancelPendingHide(pid);
      BrowserShowView(id, pid, x, y, w, h, vw, vh).catch(() => {});
      if (prevTab && prevTab !== id && !pid) {
        BrowserHideView(prevTab).catch(() => {});
      }
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measureRef.current = measure;

    // Run every frame while something animates or a drag resizes the
    // layout, then settle back to change-driven updates.
    const followFrames = (ms: number) => {
      const until = performance.now() + ms;
      const tick = () => {
        measure();
        follow = performance.now() < until ? requestAnimationFrame(tick) : 0;
      };
      if (!follow) follow = requestAnimationFrame(tick);
    };
    // Only layout transitions along the host's path can move it.
    const onTransition = (e: Event) => {
      const target = e.target as Element | null;
      const parent = target?.parentElement;
      if (target && (target.contains(el) || (parent && parent.contains(el)))) followFrames(400);
    };

    // The page moves when the host resizes, and also when a sibling along
    // the way does (a sidebar growing shifts the panel without resizing it).
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    for (let node: HTMLElement | null = el; node && node !== document.body; node = node.parentElement) {
      const parent: HTMLElement | null = node.parentElement;
      if (!parent) break;
      for (const sib of Array.from(parent.children)) ro.observe(sib);
    }

    const dragObserver = new MutationObserver(() => {
      if (document.documentElement.classList.contains("drag-resize")) followFrames(60_000);
      else {
        if (follow) cancelAnimationFrame(follow);
        follow = 0;
        schedule();
      }
    });
    dragObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const offOcclusion = subscribeOcclusion(schedule);
    window.addEventListener("resize", schedule);
    document.addEventListener("visibilitychange", schedule);
    document.addEventListener("transitionrun", onTransition, true);
    document.addEventListener("scroll", schedule, true);
    // A layout change nothing above reports is rare; a slow tick catches it.
    const safety = window.setInterval(schedule, 1000);
    measure();

    return () => {
      hideGen += 1;
      if (raf) cancelAnimationFrame(raf);
      if (follow) cancelAnimationFrame(follow);
      ro.disconnect();
      dragObserver.disconnect();
      offOcclusion();
      window.removeEventListener("resize", schedule);
      document.removeEventListener("visibilitychange", schedule);
      document.removeEventListener("transitionrun", onTransition, true);
      document.removeEventListener("scroll", schedule, true);
      window.clearInterval(safety);
      measureRef.current = () => {};
      lastRef.current = "";
      if (shownTab) {
        schedulePaneHide(paneRef.current, shownTab);
        shownTab = null;
      }
    };
  }, [host, enabled]);

  // A new tab, visibility, freeze, or pane change re-measures immediately.
  useLayoutEffect(() => {
    measureRef.current();
  }, [tabId, enabled, frozen, paneId]);
}
