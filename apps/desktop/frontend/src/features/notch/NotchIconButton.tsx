import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type NotchIconButtonProps = { label: string; icon: LucideIcon; small?: boolean; onClick: () => void };

/** A round icon button in the island's top strip or on a card. */
export function NotchIconButton({ label, icon: Icon, small, onClick }: NotchIconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center justify-center text-white/60 transition-colors data-[lit]:bg-white/15 data-[lit]:text-white",
        small ? "size-5 rounded-full" : "size-6 rounded-md"
      )}
    >
      <Icon className={small ? "size-3" : "size-3.5"} />
    </button>
  );
}
