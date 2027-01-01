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
        text="One place for all your agentic development"
        className="mt-2.5 whitespace-nowrap text-base font-medium tracking-[0.02em] text-white/50"
        delayMs={1500}
        stepMs={27}
      />
    </h1>
  );
}
