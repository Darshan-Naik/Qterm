import { SITE } from "@/lib/site";
import { GithubLink } from "./GithubLink";
import { InstallCommand } from "./InstallCommand";
import { MacDownloadActions } from "./MacDownloadActions";

export async function DownloadSection() {
  return (
    <section id="download" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <div className="relative overflow-hidden rounded-3xl border border-white/8 px-6 py-16 sm:px-10">
          <div className="brand-glow pointer-events-none absolute inset-0 opacity-80" />
          <div className="relative mx-auto max-w-xl text-center">
            <h2 className="text-[32px] font-semibold tracking-tight sm:text-[40px]">
              Get {SITE.name} {SITE.version}
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              Free and open source for Apple Silicon Macs. Open any folder, connect the coding agents you
              already use, and work in one quiet native window.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <MacDownloadActions className="justify-center" />
              <GithubLink />
            </div>
            <InstallCommand className="mt-8" />
          </div>
        </div>
      </div>
    </section>
  );
}
