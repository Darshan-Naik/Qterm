import type { KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { ROLE_ICONS } from "./RoleIcon";

const COLUMNS = 10;
const STEP: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS };

/** Every icon a role can have; the arrow keys move through it as it is laid out. */
export function RoleIconGrid({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...e.currentTarget.querySelectorAll("button")];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = STEP[e.key];
    const next = step ? (at + step + buttons.length) % buttons.length : e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1 : -1;
    if (at < 0 || next < 0) return;
    e.preventDefault();
    buttons[next].focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label="Icon"
      onKeyDown={onKeyDown}
      className="grid gap-1 rounded-md border border-input p-1.5"
      style={{ gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))` }}
    >
      {Object.entries(ROLE_ICONS).map(([key, Icon]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={key === value}
          aria-label={key}
          tabIndex={key === value ? 0 : -1}
          onClick={() => onChange(key)}
          className={cn(
            "flex size-7 cursor-pointer items-center justify-center rounded-md border transition-colors focus-ring",
            key === value
              ? "border-primary/60 bg-accent text-foreground"
              : "border-transparent text-muted-foreground hover:bg-hover hover:text-foreground",
          )}
        >
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}
