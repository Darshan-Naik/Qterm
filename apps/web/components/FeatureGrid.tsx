import { FEATURES, SITE } from "@/lib/site";
import { FeatureCard } from "./FeatureCard";
import { SectionHeading } from "./SectionHeading";

export function FeatureGrid() {
  return (
    <section id="features" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker={`What ships in ${SITE.version}`}
          title="Everything around the agent, kept calm"
          body="Run 42 coding agents in parallel with chat steering, MacBook notch replies, live team graphs, inline diff review, automations, and a built-in browser in one fast Mac app."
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
