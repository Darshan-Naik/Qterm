import { useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FIELD } from "@/components/ui/surfaces";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { BotFace } from "./BotFace";
import { BOT_MASCOTS, mascotFor } from "./mascots";
import { useExtensionBotFaces } from "./useExtensionBotFaces";

export type BotFacePickerProps = {
  /** The bot's name: picks the character while none is chosen. */
  name: string;
  /** Chosen face, or null for the one the name picks. */
  value: string | null;
  onChange: (icon: string, color: string | undefined) => void;
  className?: string;
};

/** Dropdown picker for a bot's face. Lazy: loads with the face renderer. */
export default function BotFacePicker({ name, value, onChange, className }: BotFacePickerProps) {
  const [open, setOpen] = useState(false);
  const { faces } = useExtensionBotFaces();
  const current = faces.some((f) => f.icon === value) ? value : mascotFor({ icon: value, name: name || "Bot" });
  const options = [
    ...BOT_MASCOTS.map((m) => ({ icon: m.id as string, label: m.label, color: m.color as string | undefined })),
    ...faces.map((f) => ({ icon: f.icon, label: f.label, color: f.color })),
  ];
  const picked = options.find((o) => o.icon === current) ?? options[0];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Face"
          className={cn(
            `flex h-8 w-full cursor-pointer items-center gap-2 px-2.5 text-left text-sm hover:bg-hover/40 ${FIELD}`,
            className
          )}
        >
          <BotFace bot={{ name: name || "Bot", icon: picked.icon, color: picked.color }} size={20} />
          <span className="min-w-0 flex-1 truncate">{picked.label}</span>
          <ChevronsUpDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground/80" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[276px] overflow-y-auto p-2">
        <div className="grid grid-cols-6 gap-1" role="radiogroup" aria-label="Face">
          {options.map((o) => {
            const on = o.icon === current;
            return (
              <WithTooltip key={o.icon} label={o.label} side="bottom" sideOffset={6}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={o.label}
                  onClick={() => {
                    onChange(o.icon, o.color);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex size-10 cursor-pointer items-center justify-center rounded-lg transition-[background-color,transform,box-shadow] duration-150 hover:bg-hover active:scale-95 focus-ring",
                    on && "bg-accent ring-1 ring-foreground/30 shadow-xs"
                  )}
                >
                  <BotFace bot={{ name: name || "Bot", icon: o.icon, color: o.color }} size={28} />
                </button>
              </WithTooltip>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
