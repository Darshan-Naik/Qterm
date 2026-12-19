import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { EventsEmit, EventsOn } from "../../../wailsjs/runtime/runtime";
import { cn } from "@/lib/utils";
import { GetBotOverlay, HideBotNote, OpenBotOverlayChat } from "./botOverlayApi";
import { useTransparentWindow } from "./useTransparentWindow";
import type { BotOverlayNote as Note } from "./types";

const NOTE_AUTO_DISMISS_MS = 10_000;
const NOTE_RESUME_MIN_MS = 2_500;

function botIdFromQuery(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("bot") || "";
}

/**
 * A line from a bot beside its face, in a window of its own: a job or an
 * approval waiting on the user, or the opening of a reply it just gave. Click to open the bot's chat; the cross dismisses it
 * until the question changes. Hovering pauses auto-dismiss so notes never
 * disappear while being read.
 */
export function BotOverlayNote() {
  const botID = botIdFromQuery();
  useTransparentWindow();
  const [note, setNote] = useState<Note | null>(null);
  const [hovered, setHovered] = useState(false);
  const remainingRef = useRef(NOTE_AUTO_DISMISS_MS);
  const startedAtRef = useRef(0);
  const noteKey = note?.key ?? null;

  const refresh = useCallback(async () => {
    if (!botID) return;
    try {
      const snap = await GetBotOverlay(botID);
      setNote(snap.note ?? null);
    } catch {
      setNote(null);
    }
  }, [botID]);

  useEffect(() => {
    void refresh();
    const offs = [
      EventsOn("bot-note:shown", (id: string) => {
        if (id === botID) {
          remainingRef.current = NOTE_AUTO_DISMISS_MS;
          void refresh();
        }
      }),
      EventsOn("bot-overlay:changed", (id: string) => {
        if (!id || id === botID) void refresh();
      }),
      EventsOn("bots:changed", () => void refresh()),
    ];
    return () => offs.forEach((off) => off?.());
  }, [botID, refresh]);

  // Reset remaining auto-dismiss duration when a fresh note arrives.
  useEffect(() => {
    remainingRef.current = NOTE_AUTO_DISMISS_MS;
  }, [noteKey]);

  // Auto-dismiss after reading window, paused while the pointer hovers over the note.
  useEffect(() => {
    if (!noteKey || hovered) return;
    const waitMs = Math.max(NOTE_RESUME_MIN_MS, remainingRef.current);
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      EventsEmit("bot-note:dismissed", { botId: botID, key: noteKey });
      void HideBotNote(botID);
    }, waitMs);
    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, waitMs - elapsed);
    };
  }, [botID, noteKey, hovered]);

  if (!note) return <div className="size-full bg-transparent" />;

  const tone =
    note.kind === "needs-you"
      ? "var(--color-status-waiting)"
      : note.kind === "done"
        ? "var(--color-status-success)"
        : "var(--color-status-running)";
  const right = note.side === "left";

  return (
    <div className={cn("flex size-full select-none items-center py-1.5", right ? "pl-1.5 pr-2" : "pl-2 pr-1.5")}>
      <div
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        className="relative flex h-full min-w-0 flex-1 items-stretch rounded-lg border border-border/70 bg-popover text-popover-foreground shadow-md"
      >
        {/* The arrow: a square on its corner, half behind the card's edge. */}
        <span
          aria-hidden
          className={cn(
            "absolute top-1/2 size-2.5 -translate-y-1/2 rotate-45 border-border/70 bg-popover",
            right ? "-right-[5.5px] border-r border-t" : "-left-[5.5px] border-b border-l"
          )}
        />
        <button
          type="button"
          onClick={() => {
            void HideBotNote(botID);
            void OpenBotOverlayChat(botID);
          }}
          className="flex min-w-0 flex-1 cursor-pointer flex-col justify-center gap-0.5 rounded-l-lg py-1.5 pl-3 pr-1 text-left outline-none"
        >
          <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium leading-4">
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: tone }} />
            <span className="truncate">{note.title || "Needs you"}</span>
          </span>
          <span className="line-clamp-2 text-[11.5px] leading-4 text-muted-foreground">{note.text}</span>
        </button>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => {
            EventsEmit("bot-note:dismissed", { botId: botID, key: note.key });
            void HideBotNote(botID);
          }}
          className="m-1 flex size-5 shrink-0 cursor-pointer items-center justify-center self-start rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="size-3" />
        </button>
      </div>
    </div>
  );
}
