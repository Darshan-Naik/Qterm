import { SITE } from "@/lib/site";
import { AgentStrip } from "./AgentStrip";
import { GithubLink } from "./GithubLink";
import { MacDownloadActions } from "./MacDownloadActions";
import { ProductWindow } from "./ProductWindow";

export async function Hero() {
  return (
    <section id="top" className="relative overflow-hidden">
      <div className="brand-glow pointer-events-none absolute inset-0" />
      <div className="site-grid pointer-events-none absolute inset-0" />
      <div className="relative mx-auto max-w-6xl px-5 pb-16 pt-14 sm:pt-22">
        <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[12px] font-medium tracking-wide text-muted-foreground">
          <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
          Qterm {SITE.version} · Native Go and Wails workspace for Mac
        </p>
        <h1 className="max-w-3xl text-[38px] font-semibold leading-[1.06] tracking-tight sm:text-[54px]">
          {SITE.tagline}
        </h1>
        <p className="mt-5 max-w-2xl text-[16px] leading-relaxed text-muted-foreground sm:text-[18px]">
          {SITE.description}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <MacDownloadActions />
          <GithubLink />
        </div>
        <AgentStrip />
        <div className="mt-12">
          <ProductWindow />
        </div>
      </div>
    </section>
  );
}
