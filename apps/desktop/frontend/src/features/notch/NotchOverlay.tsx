import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { useTransparentWindow } from "@/features/bot-overlay/useTransparentWindow";
import { useMotionLevel } from "@/lib/motion";
import { ConcaveEar } from "./ConcaveEar";
import { NotchAlertCard } from "./NotchAlertCard";
import { NotchCompact } from "./NotchCompact";
import { NotchHub } from "./NotchHub";
import { collapseNotch, openNotchTarget, reportNotchBounds } from "./notchApi";
import {
  NOTCH_ALERT_WIDTH,
  NOTCH_COLORS,
  NOTCH_COMPACT_EARS,
  NOTCH_HUB_WIDTH,
  alertAccent,
  hasActiveActivity,
  notchContentTransition,
  notchMorphTransition,
  notchSize,
} from "./notchTokens";
import { useNotchSnapshot } from "./useNotchSnapshot";
import { useRetainedAlert } from "./useRetainedAlert";

type IslandMode = "dormant" | "compact" | "alert" | "hub";

function displayIdFromQuery(): number {
  if (typeof window === "undefined") return 0;
  return Number(new URLSearchParams(window.location.search).get("display")) || 0;
}

/**
 * The island around the camera notch on one display. It rests inside the
 * notch, grows ears while agents work, blooms into an alert, and opens into
 * the hub on hover. Go decides when; this draws it and reports its size so
 * clicks pass through everywhere else.
 */
export function NotchOverlay() {
  const displayId = displayIdFromQuery();
  useTransparentWindow();
  const snapshot = useNotchSnapshot(displayId);
  const motionLevel = useMotionLevel();
  const alert = useRetainedAlert(snapshot?.alert ?? null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [measuredHeight, setMeasuredHeight] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") void collapseNotch(displayId);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [displayId]);

  const alertsOnly = snapshot?.mode === "notifications";
  const pendingCount = snapshot?.pendingAlerts.length ?? 0;
  const hasCompact = snapshot
    ? alertsOnly
      ? snapshot.activity.input.length > 0 || pendingCount > 0
      : hasActiveActivity(snapshot.activity) || pendingCount > 0
    : false;
  const mode: IslandMode = !snapshot
    ? "dormant"
    : snapshot.expanded
      ? "hub"
      : snapshot.alert
        ? "alert"
        : hasCompact
          ? "compact"
          : "dormant";
  const open = mode === "alert" || mode === "hub";

  const notch = notchSize(snapshot?.display);
  const targetWidth =
    mode === "hub"
      ? NOTCH_HUB_WIDTH
      : mode === "alert"
        ? NOTCH_ALERT_WIDTH
        : mode === "compact"
          ? notch.width + NOTCH_COMPACT_EARS
          : notch.width;
  const targetHeight = open ? Math.max(notch.height, measuredHeight || notch.height) : notch.height;

  // Measure the fixed-width content before paint so the shell springs to
  // its height in one move.
  useLayoutEffect(() => {
    const node = contentRef.current;
    if (!node || !open) return;
    const sync = () => {
      const h = Math.ceil(node.getBoundingClientRect().height);
      if (h > 0) setMeasuredHeight(h);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, mode, alert?.id]);

  useEffect(() => {
    if (mode === "dormant") {
      void reportNotchBounds(displayId, 0, 0, 0);
      return;
    }
    void reportNotchBounds(displayId, Math.ceil(targetWidth), Math.ceil(targetHeight), 0);
  }, [displayId, mode, targetWidth, targetHeight]);

  if (!snapshot) return null;

  const morph = notchMorphTransition(motionLevel);
  const fade = notchContentTransition(motionLevel);
  const visible = mode !== "dormant";
  const singleLine = targetHeight <= notch.height + 2;
  const earSize = mode === "dormant" ? 6 : singleLine ? 9 : 13;
  const bottomRadius = mode === "dormant" ? 10 : singleLine ? 12 : 22;
  const glow =
    mode === "alert" && snapshot.alert
      ? alertAccent(snapshot.alert.kind)
      : snapshot.activity.input.length > 0 || pendingCount > 0
        ? NOTCH_COLORS.waiting
        : null;
  const shadow = open
    ? `0 18px 42px rgba(0, 0, 0, 0.55), inset 0 -1px 0 ${glow ? `${glow}44` : "rgba(255, 255, 255, 0.10)"}`
    : mode === "compact"
      ? "0 4px 14px rgba(0, 0, 0, 0.35)"
      : "none";

  const openTopSession = () => {
    const { input, done, running } = snapshot.activity;
    const top = input[0] ?? (alertsOnly ? undefined : (done[0] ?? running[0]));
    void openNotchTarget(top?.sessionId ?? "");
  };

  return (
    <div className="flex h-screen w-screen select-none items-start justify-center overflow-hidden bg-transparent">
      <motion.div
        animate={{ opacity: visible ? 1 : 0 }}
        transition={
          motionLevel === "off"
            ? { duration: 0 }
            : visible
              ? { duration: 0.06, ease: "easeOut" }
              : { duration: 0.12, delay: 0.2, ease: "easeIn" }
        }
        className="flex items-start justify-center"
        style={{ pointerEvents: visible ? "auto" : "none" }}
      >
        <ConcaveEar side="left" size={earSize} transition={morph} />
        <motion.div
          animate={{
            width: targetWidth,
            height: targetHeight,
            borderBottomLeftRadius: bottomRadius,
            borderBottomRightRadius: bottomRadius,
          }}
          transition={morph}
          className="relative overflow-hidden bg-black text-white will-change-[width,height]"
          style={{ boxShadow: shadow }}
        >
          <motion.div
            animate={{ opacity: mode === "compact" ? 1 : 0 }}
            transition={fade}
            className="absolute inset-x-0 top-0"
            style={{ pointerEvents: mode === "compact" ? "auto" : "none" }}
          >
            {mode === "compact" ? (
              <NotchCompact
                display={snapshot.display}
                alertsOnly={alertsOnly}
                activity={snapshot.activity}
                pendingCount={pendingCount}
                animate={motionLevel !== "off"}
                onClick={openTopSession}
              />
            ) : null}
          </motion.div>

          {/* Laid out at its final width and centered, so text never reflows while the shell grows. */}
          <motion.div
            animate={{ opacity: open ? 1 : 0, y: open ? 0 : -4 }}
            transition={fade}
            className="absolute left-1/2 top-0 -translate-x-1/2"
            style={{ pointerEvents: open ? "auto" : "none" }}
          >
            <div ref={contentRef}>
              {mode === "hub" ? (
                <NotchHub snapshot={snapshot} />
              ) : alert ? (
                <NotchAlertCard displayId={displayId} display={snapshot.display} alert={alert} motion={motionLevel} />
              ) : null}
            </div>
          </motion.div>
        </motion.div>
        <ConcaveEar side="right" size={earSize} transition={morph} />
      </motion.div>
    </div>
  );
}
