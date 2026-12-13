import { memo, useMemo, type ComponentType } from "react";
import { Check, ChevronDown, NotebookPen, ShieldAlert, ShieldCheck, ShieldOff, Sparkles } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { ChatModeOption } from "../types";

type ModeLook = {
  label: string;
  hint: string;
  Icon: ComponentType<{ className?: string }>;
  tone: string;
};

const MODE_ORDER = ["ask", "accept-edits", "auto", "full-access", "plan"] as const;

// Status tokens, so themes carry through.
const MODE_LOOKS: Record<(typeof MODE_ORDER)[number], ModeLook> = {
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

type ComposerModePickerProps = {
  mode?: string;
  modes?: ChatModeOption[];
  disabled?: boolean;
  onChange: (mode: string) => void;
};

/** How much the agent may do without asking. */
export const ComposerModePicker = memo(function ComposerModePicker({
  mode,
  modes,
  disabled,
  onChange,
}: ComposerModePickerProps) {
  const options = useMemo(() => {
    const byId = new Map((modes || []).map((m) => [m.id, m]));
    return MODE_ORDER.map((id) => ({
      id,
      ...MODE_LOOKS[id],
      label: byId.get(id)?.label || MODE_LOOKS[id].label,
      hint: byId.get(id)?.hint || MODE_LOOKS[id].hint,
    }));
  }, [modes]);
  const current = options.find((o) => o.id === (mode || "ask")) || options[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label="How much the agent may do without asking"
        title={current.hint}
        className={cn(
          "inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[12.5px] font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
          current.tone
        )}
      >
        <current.Icon className="size-3.5 shrink-0" />
        <span className="max-w-[7.5rem] truncate">{current.label}</span>
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-72">
        {options.map((option) => (
          <DropdownMenuItem
            key={option.id}
            onClick={() => onChange(option.id)}
            className="items-start gap-2 py-1.5"
          >
            <option.Icon className={cn("mt-0.5 size-3.5 shrink-0", option.tone)} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[12px] font-medium text-foreground">{option.label}</span>
              <span className="text-[11px] leading-snug text-muted-foreground">{option.hint}</span>
            </span>
            {option.id === current.id ? <Check className="mt-0.5 size-3.5 shrink-0" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
