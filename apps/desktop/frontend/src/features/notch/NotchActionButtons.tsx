import { cn } from "@/lib/utils";
import { ACTION_TONE_CLASS, orderActions } from "./notchTokens";
import type { NotchAlertAction } from "./types";

type NotchActionButtonsProps = {
  actions: NotchAlertAction[];
  onAction: (actionId: string) => void;
  size?: "sm" | "md";
};

/** An alert's buttons, right-aligned with the primary one last. */
export function NotchActionButtons({ actions, onAction, size = "md" }: NotchActionButtonsProps) {
  if (actions.length === 0) return null;
  return (
    <div className="flex items-center justify-end gap-1.5">
      {orderActions(actions).map((action) => (
        <button
          key={action.id}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAction(action.id);
          }}
          className={cn(
            "cursor-pointer transition-colors",
            size === "sm" ? "h-6 rounded-md px-2 text-[11px]" : "h-6.5 rounded-lg px-2.5 text-[11.5px]",
            ACTION_TONE_CLASS[action.tone] ?? ACTION_TONE_CLASS.neutral,
          )}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}
