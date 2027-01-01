import { Input } from "@/components/ui/input";
import { BotFace } from "./BotFace";

type Props = {
  name: string;
  /** The face picked, or null for the one the name gives it. */
  icon: string | null;
  autoFocus?: boolean;
  onChange: (name: string) => void;
};

/** A bot's name beside the face it will have. */
export function BotNameField({ name, icon, autoFocus, onChange }: Props) {
  return (
    <div className="flex items-center gap-2">
      <BotFace bot={{ name: name || "Bot", icon }} size={28} />
      <Input
        value={name}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Reviewer"
        aria-label="Name"
      />
    </div>
  );
}
