import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BellOff, EyeOff, MessagesSquare } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { cn } from "@/lib/utils";
import {
  GetBotBubbleMenu,
  HideBotBubbleMenu,
  PickBotBubbleMenu,
  type BotOverlayMenuState,
} from "./botOverlayApi";
import { useTransparentWindow } from "./useTransparentWindow";

type MenuAction = {
  id: "hide-until-needed" | "hide-bot" | "open-bot";
  label: string;
  icon: typeof BellOff;
  separatorBefore?: boolean;
};

/**
 * Floating right-click menu for a desktop bot bubble. Hosted in its own
 * non-activating panel window so it works cleanly above fullscreen apps too.
 */
export function BotOverlayMenu() {
  useTransparentWindow();
  const [state, setState] = useState<BotOverlayMenuState | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const pickingRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await GetBotBubbleMenu();
      setState(next);
      setActiveIndex(-1);
      pickingRef.current = false;
    } catch {
      setState(null);
    }
  }, []);

  useEffect(() => {
    void load();
    const off = EventsOn("bot-overlay:menu", (next: BotOverlayMenuState | null) => {
      if (next && next.botId) {
        setState(next);
        setActiveIndex(-1);
        pickingRef.current = false;
      } else {
        void load();
      }
    });
    return () => off?.();
  }, [load]);

  const botName = state?.botName?.trim() || "bot";

  const items = useMemo<MenuAction[]>(
    () => [
      {
        id: "hide-until-needed",
        label: `Hide until ${botName} needs me`,
        icon: BellOff,
      },
      {
        id: "hide-bot",
        label: `Hide ${botName}`,
        icon: EyeOff,
      },
      {
        id: "open-bot",
        label: `Open ${botName}`,
        icon: MessagesSquare,
        separatorBefore: true,
      },
    ],
    [botName]
  );

  const choose = useCallback(
    (choice: MenuAction["id"]) => {
      if (!state?.botId || pickingRef.current) return;
      pickingRef.current = true;
      void PickBotBubbleMenu(state.botId, choice);
    },
    [state]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void HideBotBubbleMenu();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % items.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        setActiveIndex(0);
        return;
      }
      if (e.key === "End") {
        e.preventDefault();
        setActiveIndex(items.length - 1);
        return;
      }
      if (e.key === "Enter" && activeIndex >= 0 && activeIndex < items.length) {
        e.preventDefault();
        choose(items[activeIndex].id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, choose, items]);

  return (
    <div
      className="flex size-full select-none items-start justify-start bg-transparent p-2.5"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        role="menu"
        aria-label={`${botName} menu`}
        className="w-full overflow-hidden rounded-xl border border-border/80 bg-popover/95 p-1.5 text-popover-foreground shadow-[0_10px_28px_rgba(0,0,0,0.42)] backdrop-blur-md"
      >
        {items.map((item, idx) => {
          const Icon = item.icon;
          const highlighted = activeIndex === idx;
          return (
            <div key={item.id}>
              {item.separatorBefore ? <div className="my-1 h-px bg-border/70" /> : null}
              <button
                type="button"
                role="menuitem"
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseLeave={() => setActiveIndex(-1)}
                onClick={() => choose(item.id)}
                className={cn(
                  "flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[12.5px] font-normal transition-colors duration-100 active:scale-[0.99]",
                  highlighted
                    ? "bg-accent text-accent-foreground"
                    : "text-popover-foreground/90 hover:bg-accent hover:text-accent-foreground"
                )}
              >
                <Icon className="size-3.5 shrink-0 opacity-75" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
