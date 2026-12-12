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
};

/** Grid of faces to choose from. Lazy: loads with the face renderer. */
export default function BotFacePicker({ name, value, onChange }: BotFacePickerProps) {
  const { faces } = useExtensionBotFaces();
  const current = faces.some((f) => f.icon === value) ? value : mascotFor({ icon: value, name: name || "Bot" });
  const options = [
    ...BOT_MASCOTS.map((m) => ({ icon: m.id as string, label: m.label, color: m.color as string | undefined })),
    ...faces.map((f) => ({ icon: f.icon, label: f.label, color: f.color })),
  ];
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Face">
      {options.map((o) => {
        const on = o.icon === current;
        return (
          <WithTooltip key={o.icon} label={o.label} side="bottom" sideOffset={6}>
            <button
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={o.label}
              onClick={() => onChange(o.icon, o.color)}
              className={cn(
                "flex size-10 cursor-pointer items-center justify-center rounded-xl transition-[background-color,transform,box-shadow] duration-150 hover:bg-secondary/70 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                on && "bg-secondary/80 ring-1 ring-foreground/30 shadow-xs"
              )}
            >
              <BotFace bot={{ name: name || "Bot", icon: o.icon }} size={30} />
            </button>
          </WithTooltip>
        );
      })}
    </div>
  );
}
