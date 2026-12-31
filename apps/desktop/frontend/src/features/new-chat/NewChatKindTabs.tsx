import type { KeyboardEvent } from "react";
import { Bot, CalendarClock, MessageSquare, Network, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { MOTION_SPRING_PILL } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { NewChatKind } from "./newChatMemory";

export const NEW_CHAT_KIND_LOOKS: Record<
  NewChatKind,
  { label: string; Icon: LucideIcon; blurb: string; placeholder: string }
> = {
  session: { label: "Session", Icon: MessageSquare, blurb: "", placeholder: "Ask anything" },
  orchestrator: {
    label: "Orchestrator",
    Icon: Network,
    blurb: "A lead agent reads the brief and hires the team it needs.",
    placeholder: "What needs doing? Describe the outcome, not the steps",
  },
  schedule: {
    label: "Schedule",
    Icon: CalendarClock,
    blurb: "Sends this prompt to the agent at set times, or once.",
    placeholder: "What to do on each run",
  },
  bot: {
    label: "Bot",
    Icon: Bot,
    blurb: "A standing agent with a role that hands bigger work to workers.",
    placeholder: "A calm reviewer. Watches my pull requests and only speaks up when it matters",
  },
};

const ORDER: NewChatKind[] = ["session", "orchestrator", "schedule", "bot"];

type NewChatKindTabsProps = {
  kind: NewChatKind;
  /** `byPointer`: a click, after which the text is next. By keyboard the settings are. */
  onPick: (kind: NewChatKind, byPointer: boolean) => void;
};

/** What to start, as pills; one highlight slides to the pick. Only icons where the tab is narrow. */
export function NewChatKindTabs({ kind, onPick }: NewChatKindTabsProps) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = ORDER.indexOf(kind);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: ORDER.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = ORDER[(to + ORDER.length) % ORDER.length];
    onPick(next, false);
    e.currentTarget.querySelector<HTMLElement>(`[data-new-chat-kind="${next}"]`)?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label="What to start"
      onKeyDown={onKeyDown}
      className="flex items-center justify-center gap-1"
    >
      {ORDER.map((id) => {
        const { label, Icon } = NEW_CHAT_KIND_LOOKS[id];
        const on = kind === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            data-new-chat-kind={id}
            tabIndex={on ? 0 : -1}
            aria-selected={on}
            aria-label={label}
            title={label}
            onClick={(e) => onPick(id, e.detail > 0)}
            className={cn(
              "relative isolate inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-sm transition-colors focus-ring",
              on ? "text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground"
            )}
          >
            {on ? (
              <motion.span
                layoutId="new-chat-kind"
                transition={MOTION_SPRING_PILL}
                className="absolute inset-0 -z-10 rounded-full bg-accent"
              />
            ) : null}
            <Icon className="size-3.5 shrink-0" />
            <span className="@max-[28rem]/new-chat:hidden">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
