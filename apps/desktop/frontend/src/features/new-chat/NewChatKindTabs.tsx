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
    placeholder: "Who it is and how it works",
  },
};

const ORDER: NewChatKind[] = ["session", "orchestrator", "schedule", "bot"];

type NewChatKindTabsProps = {
  kind: NewChatKind;
  onPick: (kind: NewChatKind) => void;
};

/** What to start, as pills; one highlight slides to the pick. */
export function NewChatKindTabs({ kind, onPick }: NewChatKindTabsProps) {
  return (
    <div role="tablist" aria-label="What to start" className="flex items-center justify-center gap-1">
      {ORDER.map((id) => {
        const { label, Icon } = NEW_CHAT_KIND_LOOKS[id];
        const on = kind === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onPick(id)}
            className={cn(
              "relative isolate inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              on ? "text-foreground" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
            )}
          >
            {on ? (
              <motion.span
                layoutId="new-chat-kind"
                transition={MOTION_SPRING_PILL}
                className="absolute inset-0 -z-10 rounded-full bg-accent"
              />
            ) : null}
            <Icon className="size-3.5" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
