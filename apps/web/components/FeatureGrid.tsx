import { FEATURES } from "@/lib/site";
import { FeatureCard } from "./FeatureCard";
import { SectionHeading } from "./SectionHeading";

export function FeatureGrid() {
  return (
    <section id="features" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker="Features"
          title="Everything around the agent"
          body="Review, browser, worktrees and alerts in one native Mac app, written in Go and TypeScript."
        />
        <div className="mt-10 grid gap-5 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <FeatureCard key={feature.title} title={feature.title} body={feature.body} visual={feature.visual} />
          ))}
        </div>
      </div>
    </section>
  );
}
