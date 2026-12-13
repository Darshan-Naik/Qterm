import { FEATURES } from "@/lib/site";
import { FeatureCard } from "./FeatureCard";
import { SectionHeading } from "./SectionHeading";

export function FeatureGrid() {
  return (
    <section id="features" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker="What ships in 2.0"
          title="Everything around the agent, kept calm"
          body="Run multiple coding agents in parallel with the editor, diff review, team canvas, and browser built directly into one native Mac app."
        />
        <div className="mt-10 grid gap-5 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <FeatureCard
              key={feature.title}
              title={feature.title}
              body={feature.body}
              visual={feature.visual}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
