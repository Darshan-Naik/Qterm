import { OnboardingWelcomeLine } from "./OnboardingWelcomeLine";

export function OnboardingWelcomeTitle() {
  return (
    <h1 className="mt-5 text-center [@media(min-height:640px)]:mt-9">
      <OnboardingWelcomeLine
        text="Qterm"
        className="text-4xl font-semibold tracking-tight text-white"
        delayMs={900}
        stepMs={92}
      />
      <OnboardingWelcomeLine
        text="Every agent, every machine"
        className="mt-2.5 text-base font-medium tracking-[0.06em] text-white/50"
        delayMs={1500}
        stepMs={42}
      />
    </h1>
  );
}
