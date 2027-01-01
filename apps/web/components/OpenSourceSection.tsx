import { SITE } from "@/lib/site";
import { ContributorGlanceSection } from "./ContributorGlanceSection";

const OPEN_PILLARS = [
  {
    title: "Your subscriptions, no markup",
    body: "Agents sign in with the plans and API keys you already have. Qterm has no account of its own and sells no tokens.",
  },
  {
    title: "Yours to extend",
    body: "Add an agent CLI as one table entry. Add your own panels and themes as extensions.",
  },
  {
    title: "MIT licensed",
    body: "The code is on GitHub. Read how your keys are handled, send a change, or fork it.",
  },
] as const;

export function OpenSourceSection() {
  return (
    <section className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <div className="rounded-3xl border border-white/8 bg-card/45 px-6 py-10 sm:px-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                Free &amp; open source
              </p>
              <h2 className="mt-2 text-[28px] font-semibold tracking-tight sm:text-[34px]">
                Use it, extend it, or fork it
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
                No paid plan and no seat price.
              </p>
            </div>
            <a
              href={SITE.github}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl border border-white/14 bg-white/[0.05] px-4 text-[13.5px] font-medium text-foreground transition-colors hover:border-white/24 hover:bg-white/[0.1]"
            >
              View source on GitHub
            </a>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {OPEN_PILLARS.map((pillar) => (
              <div key={pillar.title} className="rounded-2xl border border-white/8 bg-background/60 px-5 py-4">
                <h3 className="text-[14.5px] font-medium tracking-tight text-foreground">{pillar.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{pillar.body}</p>
              </div>
            ))}
          </div>

          <ContributorGlanceSection />
        </div>
      </div>
    </section>
  );
}
