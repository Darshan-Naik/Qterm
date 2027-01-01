import type { KeyboardEvent } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeCardArt } from "./ThemeCardArt";
import { applyThemeChoice } from "./themeChoices";
import { useThemeSwatches } from "./themeSwatches";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Every theme as a card: click one, or move with the arrow keys, and it applies at once. */
export function ThemeCards() {
  const { current, swatches } = useThemeSwatches();

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = STEP[e.key];
    if (!step) return;
    e.preventDefault();
    const at = (Math.max(0, swatches.findIndex((s) => s.key === current)) + step + swatches.length) % swatches.length;
    applyThemeChoice(swatches[at].key);
    (e.currentTarget.children[at] as HTMLElement).focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      onKeyDown={onKeyDown}
      className="grid grid-cols-[repeat(auto-fill,minmax(145px,1fr))] gap-2.5"
    >
      {swatches.map((swatch) => {
        const picked = swatch.key === current;
        return (
          <button
            key={swatch.key}
            type="button"
            role="radio"
            aria-checked={picked}
            tabIndex={picked ? 0 : -1}
            onClick={() => applyThemeChoice(swatch.key)}
            className={cn(
              "cursor-pointer overflow-hidden rounded-lg border text-left transition-colors focus-ring",
              picked ? "border-primary" : "border-border/60 hover:border-border",
            )}
          >
            <ThemeCardArt swatch={swatch} />
            <span className="flex items-center gap-1.5 border-t border-border/60 bg-card px-2 py-1.5">
              <span className="min-w-0 flex-1 truncate text-xs font-medium">{swatch.label}</span>
              {picked ? <Check className="size-3 shrink-0 text-primary" /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
