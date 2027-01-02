import { SITE } from "@/lib/site";
import { AgentStrip } from "./AgentStrip";
import { GithubLink } from "./GithubLink";
import { InstallCommand } from "./InstallCommand";
import { ProductWindow } from "./ProductWindow";

export async function Hero() {
  return (
    <section id="top" className="overflow-hidden">
      <div className="mx-auto max-w-6xl px-5 pb-16 pt-14 sm:pt-22">
        <p className="mb-4 font-mono text-[11.5px] uppercase tracking-[0.14em] text-muted-foreground">
          Qterm for macOS, Linux &amp; Windows
        </p>
        <h1 className="max-w-3xl text-balance text-[38px] font-semibold leading-[1.06] tracking-tight sm:text-[54px]">
          {SITE.tagline}
        </h1>
        <p className="mt-5 max-w-2xl text-pretty text-[16px] leading-relaxed text-muted-foreground sm:text-[18px]">
          {SITE.description}
        </p>
        <InstallCommand className="mt-8 max-w-2xl" />
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <GithubLink />
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-muted-foreground">
            <span>Your own subscriptions</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span>No Qterm account</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span>Free &amp; MIT open source</span>
          </p>
        </div>
        <AgentStrip />
        <div className="mt-12">
          <ProductWindow />
        </div>
      </div>
    </section>
  );
}
