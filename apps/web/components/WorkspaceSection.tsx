import { WORKSPACE_POINTS } from "@/lib/site";
import { SectionHeading } from "./SectionHeading";

export function WorkspaceSection() {
  return (
    <section id="workspace" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker="Workspace"
          title="More than a shell"
          body="The harness wraps agents with the surfaces you need to ship: orchestrators, review, browser, and extensions, without dashboard clutter."
        />
        <div className="mx-auto mt-10 grid max-w-4xl gap-4 sm:grid-cols-3">
          {WORKSPACE_POINTS.map((point) => (
            <article
              key={point.title}
              className="rounded-2xl border border-white/8 bg-card/60 px-5 py-5"
            >
              <h3 className="text-[15px] font-medium tracking-tight">{point.title}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{point.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
