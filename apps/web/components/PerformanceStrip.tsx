import { PERFORMANCE_PILLARS } from "@/lib/site";

export function PerformanceStrip() {
  return (
    <section aria-label="Architecture highlights" className="border-t border-white/6 py-14">
      <div className="mx-auto grid max-w-6xl gap-4 px-5 sm:grid-cols-3">
        {PERFORMANCE_PILLARS.map((pillar) => (
          <div
            key={pillar.title}
            className="rounded-2xl border border-white/8 bg-card/50 px-5 py-5 transition-colors hover:border-white/14"
          >
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground/80">
              {pillar.eyebrow}
            </p>
            <h2 className="mt-2 text-[16px] font-medium tracking-tight text-foreground">
              {pillar.title}
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">{pillar.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
