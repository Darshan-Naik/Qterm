import { useEffect, useRef } from "react";
import { useMotionSync } from "@/hooks/useMotionSync";
import { cn } from "@/lib/utils";
import { NotchAlertCard } from "./NotchAlertCard";
import { NotchCompact } from "./NotchCompact";
import { NotchEar } from "./NotchEar";
import { NotchHub } from "./NotchHub";
import { notchApi } from "./notchApi";
import { shapeOf, viewOf } from "./notchView";
import { cardKey } from "./replyDrafts";
import { useContentHeight } from "./useContentHeight";
import { useLastAlert } from "./useLastAlert";
import { useNotchPointer } from "./useNotchPointer";
import { useNotchSnapshot } from "./useNotchSnapshot";

const NO_HOUSING = { width: 0, height: 0 };

/**
 * The island around a display's camera housing. It is always drawn at the
 * housing's own size at least, so it opens out of the housing and folds back
 * into it, and its content is laid out at its final width from the start so
 * text never reflows on the way.
 */
export function NotchOverlay({ displayId }: { displayId: number }) {
  useMotionSync();
  useNotchPointer();
  const snap = useNotchSnapshot(displayId);
  const alert = useLastAlert(snap?.alert);
  const contentRef = useRef<HTMLDivElement>(null);
  const contentHeight = useContentHeight(contentRef);

  const view = viewOf(snap);
  const open = view === "alert" || view === "hub";
  const shape = shapeOf(view, snap?.housing ?? NO_HOUSING, contentHeight);

  // Go lets clicks by everywhere but here.
  const width = view === "dormant" ? 0 : shape.width;
  const height = view === "dormant" ? 0 : shape.height;
  useEffect(() => {
    if (snap) notchApi.reportSize(displayId, width, height);
  }, [displayId, !snap, width, height]);

  return (
    <div className="flex h-full w-full select-none items-start justify-center overflow-hidden">
      <div className={cn("notch-fade flex items-start", view === "dormant" && "pointer-events-none opacity-0")}>
        <NotchEar side="left" size={shape.ear} />
        <div
          className={cn("notch-morph relative overflow-hidden bg-black", open && "shadow-2xl")}
          style={{
            width: shape.width,
            height: shape.height,
            borderBottomLeftRadius: shape.radius,
            borderBottomRightRadius: shape.radius,
          }}
        >
          <div className={cn("notch-fade absolute inset-x-0 top-0", view !== "compact" && "pointer-events-none opacity-0")}>
            {snap && view === "compact" ? <NotchCompact snap={snap} /> : null}
          </div>
          <div
            className={cn(
              "notch-fade absolute left-1/2 top-0 -translate-x-1/2",
              !open && "pointer-events-none opacity-0"
            )}
          >
            <div ref={contentRef}>
              {snap && view === "hub" ? (
                <NotchHub snap={snap} />
              ) : snap && alert ? (
                <NotchAlertCard
                  key={cardKey(alert)}
                  displayId={displayId}
                  housing={snap.housing}
                  alert={alert}
                  held={snap.held}
                  waiting={snap.pending.length}
                />
              ) : null}
            </div>
          </div>
        </div>
        <NotchEar side="right" size={shape.ear} />
      </div>
    </div>
  );
}
