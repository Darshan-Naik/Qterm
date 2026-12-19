import type { ComponentType } from "react";
import { NotebookPen, ShieldAlert, ShieldCheck, ShieldOff, Sparkles } from "lucide-react";

export type ModeLook = {
  label: string;
  hint: string;
  Icon: ComponentType<{ className?: string }>;
  tone: string;
};

export const MODE_ORDER = ["ask", "accept-edits", "auto", "full-access", "plan"] as const;

export type ModeId = (typeof MODE_ORDER)[number];

// Status tokens, so themes carry through.
export const MODE_LOOKS: Record<ModeId, ModeLook> = {
  ask: {
    label: "Ask first",
    hint: "Asks before editing files or running commands",
    Icon: ShieldCheck,
    tone: "text-muted-foreground",
  },
  "accept-edits": {
    label: "Auto-edit",
    hint: "Edits files without asking; still asks before commands and background work",
    Icon: ShieldAlert,
    tone: "text-[color:var(--color-status-waiting)]",
  },
  auto: {
    label: "Auto",
    hint: "The agent's own safety check decides each action and asks only when unsure",
    Icon: Sparkles,
    tone: "text-[color:var(--color-status-success)]",
  },
  "full-access": {
    label: "Full access",
    hint: "Never asks: edits, commands, and background work all run unprompted",
    Icon: ShieldOff,
    tone: "text-[color:var(--color-status-error)]",
  },
  plan: {
    label: "Plan only",
    hint: "Reads and plans; changes nothing",
    Icon: NotebookPen,
    tone: "text-primary",
  },
};
