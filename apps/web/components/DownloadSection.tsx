import { SITE } from "@/lib/site";
import { GithubLink } from "./GithubLink";
import { InstallCommand } from "./InstallCommand";
import { MacDownloadActions } from "./MacDownloadActions";

export async function DownloadSection() {
  return (
    <section id="download" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <div className="rounded-3xl border border-white/8 bg-card/45 px-6 py-16 sm:px-10">
          <div className="mx-auto max-w-xl text-center">
            <h2 className="text-[32px] font-semibold tracking-tight sm:text-[40px]">
              Get {SITE.name} {SITE.version}
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              Free and open source for Apple Silicon Macs. Open a folder, pick an agent you already use, and
              start.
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
