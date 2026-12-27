import type { ComponentType } from "react";
import { agentModes, modelAllowsMode, type ModeId, type ModeModel } from "@/lib/permissionModes";
import { NotebookPen, ShieldAlert, ShieldCheck, ShieldOff, Sparkles } from "lucide-react";

export type ModeLook = {
  label: string;
  hint: string;
  Icon: ComponentType<{ className?: string }>;
  tone: string;
};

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
    hint: "Goes ahead with routine actions; asks about risky ones",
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

export type ModeOption = ModeLook & { id: ModeId; disabled: boolean };

/**
 * The modes to offer: the ones the agent has, with what the model rules out
 * greyed rather than gone, saying so.
 */
export function modeOptions(own: readonly string[] | undefined, model: ModeModel): ModeOption[] {
  return agentModes(own).map((id) => {
    const disabled = !modelAllowsMode(id, model);
    return { id, ...MODE_LOOKS[id], disabled, ...(disabled ? { hint: "Not on this model" } : {}) };
  });
}
