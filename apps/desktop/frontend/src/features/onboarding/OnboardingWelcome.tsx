import { Button } from "@/components/ui/button";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { OnboardingWelcomeArt } from "./OnboardingWelcomeArt";
import { OnboardingWelcomeBg } from "./OnboardingWelcomeBg";
import { OnboardingWelcomeTitle } from "./OnboardingWelcomeTitle";

export function OnboardingWelcome({
  onStart,
  onSkip,
}: {
  onStart: () => void;
  onSkip: () => void;
}) {
  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-[#0b0b0a] text-white">
      <OnboardingWelcomeBg />
      <div className="relative z-10 h-[var(--titlebar-height)] shrink-0 titlebar-drag" aria-hidden onDoubleClick={handleTitlebarDoubleClick} />
      <div className="relative z-10 flex min-h-0 flex-1 overflow-y-auto px-6 py-4 [@media(min-height:720px)]:py-10">
        <div className="m-auto flex w-full max-w-[420px] flex-col items-center">
          <OnboardingWelcomeArt />
          <OnboardingWelcomeTitle />
          <div className="setup-welcome-cta mt-6 flex w-full max-w-[15rem] flex-col items-center gap-2 titlebar-no-drag [@media(min-height:640px)]:mt-10">
            <Button size="lg" className="w-full rounded-lg" onClick={onStart}>
              Get started
            </Button>
            <Button
              variant="ghost"
              className="text-white/65 hover:bg-white/10 hover:text-white/90"
              onClick={onSkip}
            >
              Skip
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
