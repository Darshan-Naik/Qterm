import { X } from "lucide-react";

/** The small × that takes an alert down. */
export function NotchDismissButton({ onDismiss }: { onDismiss: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onDismiss();
      }}
      aria-label="Dismiss"
      className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/15 hover:text-white"
    >
      <X className="size-2.5" />
    </button>
  );
}
