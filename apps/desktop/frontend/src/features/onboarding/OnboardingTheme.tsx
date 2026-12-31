import { BUILTIN_THEMES } from "@/features/themes";
import { useUI } from "@/store/ui";
import { OnboardingThemeCard } from "./OnboardingThemeCard";

export function OnboardingTheme() {
  const theme = useUI((s) => s.theme);

  return (
    <div className="w-full">
      <h1 className="text-xl font-semibold tracking-tight">Choose a theme</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
        Pick a look. You can change this anytime in Settings.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 [@media(min-height:640px)]:mt-6">
        {BUILTIN_THEMES.map((item) => (
          <OnboardingThemeCard
            key={item.id}
            id={item.id}
            label={item.label}
            hint={item.hint}
            selected={theme === item.id}
          />
        ))}
      </div>
    </div>
  );
}
