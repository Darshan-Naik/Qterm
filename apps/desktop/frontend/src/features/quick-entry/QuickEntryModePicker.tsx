import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { MODE_LOOKS, type ModeOption } from "@/features/chat/composer/modeLooks";
import { cn } from "@/lib/utils";

type QuickEntryModePickerProps = {
  options: ModeOption[];
  selected: string;
  onSelect: (mode: string) => void;
  onClose: () => void;
};

/** Inline permission mode picker rendered under the Quick Entry card so the window grows to fit. */
export function QuickEntryModePicker({ options, selected, onSelect, onClose }: QuickEntryModePickerProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const target =
      list.querySelector<HTMLButtonElement>('[data-selected="true"]:not([disabled])') ??
      list.querySelector<HTMLButtonElement>("button:not([disabled])");
    target?.focus({ preventScroll: true });
  }, []);

  const moveFocus = (delta: number) => {
    const buttons = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? []);
    if (buttons.length === 0) return;
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[(at + delta + buttons.length) % buttons.length];
    next?.focus();
  };

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Permission mode"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
          return;
        }
        if (e.key === "ArrowDown") {
          e.preventDefault();
          moveFocus(1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          moveFocus(-1);
        }
      }}
      className="mt-1.5 overflow-hidden rounded-xl border border-border bg-popover p-1 text-xs text-popover-foreground"
    >
      {options.map(({ id, label, hint, disabled }) => {
        const look = MODE_LOOKS[id];
        const Icon = look?.Icon;
        const isSelected = id === selected;
        return (
          <button
            key={id}
            type="button"
            role="option"
            disabled={disabled}
            aria-selected={isSelected}
            data-selected={isSelected || undefined}
            onClick={() => onSelect(id)}
            className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-hover focus-visible:bg-hover focus-ring-inset disabled:pointer-events-none disabled:opacity-45"
          >
            {Icon ? <Icon className={cn("mt-0.5 size-3.5 shrink-0", look.tone)} /> : null}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium text-foreground">{label}</span>
              <span className="text-meta text-muted-foreground">{hint}</span>
            </span>
            {isSelected ? <Check className="mt-0.5 size-3.5 shrink-0 text-foreground" /> : null}
          </button>
        );
      })}
    </div>
  );
}
