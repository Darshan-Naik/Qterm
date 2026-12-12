import { FEATURES } from "@/lib/site";
import { FeatureCard } from "./FeatureCard";
import { SectionHeading } from "./SectionHeading";

export function FeatureGrid() {
  return (
    <section id="features" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker="Why Qterm"
          title="A quieter agent workspace"
          body="A fast native Mac harness: projects, sessions, chat and terminal, and tools that stay out of the way so you stay in flow."
        />
        <div className="mt-10 grid gap-5 sm:mt-12 sm:grid-cols-2">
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
