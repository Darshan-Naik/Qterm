import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { BotPickerRow } from "./BotPickerRow";
import { HideBotPicker, ListBotPicker, NewBotFromPicker, PickBot, ToggleBotBubbles } from "./botOverlayApi";
import { useTransparentWindow } from "./useTransparentWindow";
import type { BotOverlaySnapshot } from "./types";

/**
 * The list of bots the bots shortcut opens from any app. Arrows and Enter,
 * or a bot's number, open its chat.
 */
export function BotPicker() {
  useTransparentWindow();
  // Null until they have been read: nothing is offered before.
  const [bots, setBots] = useState<BotOverlaySnapshot[] | null>(null);
  // By id: a bot that starts waiting on the user moves up under the highlight.
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = Math.max(0, bots?.findIndex((b) => b.id === activeId) ?? 0);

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
        setActiveId(null);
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
      if (!bots) return;
      if (bots.length === 0) {
        if (e.key !== "Enter") return;
        e.preventDefault();
        void NewBotFromPicker();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveId(bots[(active + 1) % bots.length].id);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveId(bots[(active - 1 + bots.length) % bots.length].id);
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
        <div className="px-3 pb-1 pt-2.5 text-meta font-medium uppercase tracking-wider text-muted-foreground">
          Bots
        </div>
        <div role="listbox" aria-label="Bots" className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">
          {!bots ? null : bots.length === 0 ? (
            <button
              type="button"
              onClick={() => void NewBotFromPicker()}
              className="flex w-full items-center gap-2.5 rounded-lg bg-accent px-2 py-1.5 text-left text-accent-foreground outline-none"
            >
              <span className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                <Plus className="size-3.5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium leading-tight">New bot</span>
                <span className="truncate text-meta leading-tight text-muted-foreground">Opens Qterm to set it up</span>
              </span>
              <Kbd>↵</Kbd>
            </button>
          ) : (
            bots.map((bot, i) => (
              <BotPickerRow
                key={bot.id}
                bot={bot}
                index={i}
                active={i === active}
                onHover={() => setActiveId(bot.id)}
                onPick={() => pick(bot)}
              />
            ))
          )}
        </div>
        <div className="flex items-center justify-between border-t border-border/60 px-3 py-1.5 text-meta text-muted-foreground">
          <span>{bots?.length ? "Enter or 1-9 to open" : "Esc to close"}</span>
          <button
            type="button"
            className="rounded px-1.5 py-0.5 hover:bg-hover hover:text-foreground"
            onClick={() => void ToggleBotBubbles()}
          >
            Faces on or off
          </button>
        </div>
      </div>
    </div>
  );
}
