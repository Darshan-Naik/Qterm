import { useState } from "react";
import { formatTime } from "@/lib/formatTime";
import type { MotionLevel } from "@/store/defaults";
import { AlertGlyph } from "./AlertGlyph";
import { NotchActionButtons } from "./NotchActionButtons";
import { NotchDismissButton } from "./NotchDismissButton";
import { NotchProjectTag } from "./NotchProjectTag";
import { NotchReplyForm } from "./NotchReplyForm";
import { dismissNotchAlert, openNotchAlert, replyNotchAlert, runNotchAlertAction } from "./notchApi";
import { NOTCH_ALERT_WIDTH, alertAccent, notchSize } from "./notchTokens";
import type { NotchAlert, NotchDisplay } from "./types";

type NotchAlertCardProps = {
  displayId: number;
  display: NotchDisplay;
  alert: NotchAlert;
  motion: MotionLevel;
};

/** A notification blooming out of the notch: what happened, its buttons, a reply. */
export function NotchAlertCard({ displayId, display, alert, motion }: NotchAlertCardProps) {
  const [hovered, setHovered] = useState(false);
  const notch = notchSize(display);
  const dismiss = () => void dismissNotchAlert(alert.id);

  return (
    <div
      className="relative flex flex-col text-white"
      style={{ width: NOTCH_ALERT_WIDTH }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      {/* The top strip sits either side of the camera housing. */}
      <div className="flex shrink-0 items-center px-3.5" style={{ height: notch.height }}>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <AlertGlyph kind={alert.kind} />
          <NotchProjectTag
            project={alert.project}
            color={alert.color}
            className="text-[10.5px] font-medium text-white/70"
          />
        </div>
        <span className="shrink-0" style={{ width: notch.width }} aria-hidden />
        <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
          <span className="font-mono text-[10px] text-white/45">{formatTime(alert.createdAt)}</span>
          <NotchDismissButton onDismiss={dismiss} />
        </div>
      </div>

      <div className="flex flex-col gap-2.5 px-3.5 pb-3 pt-1">
        <button
          type="button"
          onClick={() => void openNotchAlert(alert.id)}
          className="flex w-full min-w-0 cursor-pointer flex-col gap-0.5 text-left outline-none"
        >
          <span className="truncate text-[12.5px] font-medium leading-[17px] text-white">{alert.title}</span>
          {alert.body ? (
            <span className="line-clamp-2 text-[11.5px] leading-[15.5px] text-white/65">{alert.body}</span>
          ) : null}
        </button>
        {alert.hasReply ? (
          <NotchReplyForm
            displayId={displayId}
            placeholder={alert.replyPlaceholder}
            onReply={(text) => void replyNotchAlert(alert.id, text)}
            onEscape={dismiss}
          />
        ) : null}
        <NotchActionButtons
          actions={alert.actions ?? []}
          onAction={(actionId) => void runNotchAlertAction(alert.id, actionId)}
        />
      </div>

      {/* Countdown hairline; pauses while hovered, as the alert does. */}
      {alert.durationMs > 0 && motion !== "off" ? (
        <div className="h-[2px] w-full overflow-hidden bg-white/[0.06]">
          <div
            key={alert.id}
            className="h-full origin-left"
            style={{
              backgroundColor: alertAccent(alert.kind),
              opacity: 0.75,
              animation: `notch-countdown ${alert.durationMs}ms linear forwards`,
              animationPlayState: hovered ? "paused" : "running",
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
