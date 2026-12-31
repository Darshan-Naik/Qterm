import { cn } from "@/lib/utils";
import { applyThemeChoice } from "@/features/themes";
import type { ThemeMode } from "@/store/ui";

export function OnboardingThemeCard({
  id,
  label,
  hint,
  selected,
}: {
  id: ThemeMode;
  label: string;
  hint: string;
  selected: boolean;
}) {
  const isLight = id === "light";
  const isModern = id === "modern-dark";
  const isContrast = id === "high-contrast";
  const paneBg = isLight ? "bg-[#f7f7f5]" : isModern ? "bg-[#1f1f1f]" : isContrast ? "bg-black" : "bg-[#1c1c1b]";
  const sideBg = isLight ? "bg-[#ecece8]" : isModern ? "bg-[#181818]" : isContrast ? "bg-black" : "bg-[#141413]";
  const sideBorder = isLight
    ? "border-black/8"
    : isModern
      ? "border-[#2b2b2b]"
      : isContrast
        ? "border-[#5a9fb5]"
        : "border-white/8";
  const lineStrong = isLight ? "bg-black/20" : isContrast ? "bg-white/80" : isModern ? "bg-[#cccccc]/50" : "bg-white/20";
  const lineSoft = isLight ? "bg-black/10" : isModern ? "bg-[#9d9d9d]/40" : "bg-white/10";
  const lineMid = isLight ? "bg-black/18" : isModern ? "bg-[#cccccc]/35" : "bg-white/18";

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => applyThemeChoice(id)}
      className={cn(
        "flex flex-col gap-2 rounded-xl border p-2 text-left transition-colors focus-ring",
        selected
          ? "border-primary/70 bg-accent/60 ring-1 ring-primary/40"
          : "border-border/60 bg-card/40 hover:border-border hover:bg-hover",
      )}
    >
      <span
        className={cn(
          "relative block h-12 overflow-hidden rounded-lg border [@media(min-height:680px)]:h-[72px]",
          id === "light" && "border-black/10 bg-[#f7f7f5]",
          id === "dark" && "border-white/10 bg-[#1c1c1b]",
          id === "modern-dark" && "border-[#2b2b2b] bg-[#1f1f1f]",
          isContrast && "border-[#5a9fb5] bg-black",
          id === "system" && "border-black/10 dark:border-white/10",
          selected && "border-primary/40",
        )}
      >
        {id === "system" ? (
          <>
            <span className="absolute inset-y-0 left-0 w-1/2 bg-[#f7f7f5]">
              <span className="mt-4 ml-1 block h-1 w-6 rounded-full bg-black/20" />
              <span className="mt-1 ml-1 block h-1 w-4 rounded-full bg-black/10" />
            </span>
            <span className="absolute inset-y-0 right-0 w-1/2 bg-[#1c1c1b]">
              <span className="mt-4 ml-1 block h-1 w-6 rounded-full bg-white/20" />
              <span className="mt-1 ml-1 block h-1 w-4 rounded-full bg-white/10" />
            </span>
            <span className="absolute inset-y-0 left-1/2 w-px bg-black/20" />
          </>
        ) : (
          <>
            <span
              className={cn(
                "absolute inset-y-0 left-0 w-[28%] border-r",
                sideBorder,
                sideBg,
              )}
            >
              <span className={cn("mx-1 mt-4 block h-1 rounded-full", lineStrong)} />
              <span className={cn("mx-1 mt-1 block h-1 w-2/3 rounded-full", lineSoft)} />
              {isModern ? (
                <span className="absolute bottom-2 left-1 right-1 h-0.5 rounded-full bg-[#0078d4]" />
              ) : null}
              {isContrast ? (
                <span className="absolute bottom-2 left-1 right-1 h-0.5 rounded-full bg-[#f38518]" />
              ) : null}
            </span>
            <span className={cn("absolute inset-y-0 left-[28%] right-0 px-1.5 pt-4", paneBg)}>
              <span className={cn("block h-1 w-3/4 rounded-full", lineMid)} />
              <span className={cn("mt-1 block h-1 w-1/2 rounded-full", lineSoft)} />
            </span>
          </>
        )}
      </span>
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-meta text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}
