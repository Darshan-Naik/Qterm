import { useCallback, useEffect, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { BotPickerRow } from "./BotPickerRow";
import { HideBotPicker, ListBotPicker, PickBot, ToggleBotBubbles } from "./botOverlayApi";
import { useTransparentWindow } from "./useTransparentWindow";
import type { BotOverlaySnapshot } from "./types";

/**
 * The list of bots the bots shortcut opens from any app. Arrows and Enter,
 * or a bot's number, open its chat.
 */
export function BotPicker() {
  useTransparentWindow();
  const [bots, setBots] = useState<BotOverlaySnapshot[]>([]);
  const [active, setActive] = useState(0);

  const load = useCallback(async () => {
    try {
      setBots((await ListBotPicker()) || []);
    } catch {
      setBots([]);
    }
  }, []);

  useEffect(() => {
    void load();
    const offs = [
      EventsOn("bot-picker:shown", () => {
        setActive(0);
        void load();
      }),
      EventsOn("bots:changed", () => void load()),
      EventsOn("bot-overlay:changed", () => void load()),
    ];
    return () => offs.forEach((off) => off?.());
  }, [load]);

  const pick = useCallback((bot: BotOverlaySnapshot | undefined) => {
    if (bot) void PickBot(bot.id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void HideBotPicker();
        return;
      }
      if (bots.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((i) => (i + 1) % bots.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => (i <= 0 ? bots.length - 1 : i - 1));
      } else if (e.key === "Enter") {
        e.preventDefault();
        pick(bots[active]);
      } else if (/^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        pick(bots[Number(e.key) - 1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bots, active, pick]);

  return (
    <div className="flex size-full select-none items-start bg-transparent p-2.5" onContextMenu={(e) => e.preventDefault()}>
      <div className="flex max-h-full w-full flex-col overflow-hidden rounded-xl border border-border/80 bg-popover/95 text-popover-foreground shadow-[0_10px_28px_rgba(0,0,0,0.42)] backdrop-blur-md">
        <div className="px-3 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Bots
        </div>
        <div role="listbox" aria-label="Bots" className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">
          {bots.length === 0 ? (
            <p className="px-2 py-3 text-[12px] text-muted-foreground">No bots yet.</p>
          ) : (
            bots.map((bot, i) => (
              <BotPickerRow
                key={bot.id}
                bot={bot}
                index={i}
                active={i === active}
                onHover={() => setActive(i)}
                onPick={() => pick(bot)}
              />
            ))
          )}
        </div>
        <div className="flex items-center justify-between border-t border-border/60 px-3 py-1.5 text-[10.5px] text-muted-foreground">
          <span>Enter or 1-9 to open</span>
          <button
            type="button"
            className="rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
            onClick={() => void ToggleBotBubbles()}
          >
            Faces on or off
          </button>
        </div>
      </div>
    </div>
  );
}
