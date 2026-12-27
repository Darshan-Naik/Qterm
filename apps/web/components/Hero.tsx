import { SITE } from "@/lib/site";
import { AgentStrip } from "./AgentStrip";
import { GithubLink } from "./GithubLink";
import { InstallCommand } from "./InstallCommand";
import { MacDownloadActions } from "./MacDownloadActions";
import { ProductWindow } from "./ProductWindow";

export async function Hero() {
  return (
    <section id="top" className="relative overflow-hidden">
      <div className="brand-glow pointer-events-none absolute inset-0" />
      <div className="relative mx-auto max-w-6xl px-5 pb-16 pt-14 sm:pt-22">
        <p className="mb-4 font-mono text-[11.5px] uppercase tracking-[0.14em] text-muted-foreground">
          Qterm {SITE.version} for macOS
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
        <InstallCommand className="mt-6 max-w-2xl" />
        <p className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-muted-foreground/85">
          <span>Zero token markup</span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span>Bring your own subscriptions</span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span>Free &amp; MIT open source</span>
        </p>
        <AgentStrip />
        <div className="mt-12">
          <ProductWindow />
        </div>
      </div>
    </section>
  );
}
