import { MACHINE_POINTS, PLACES } from "@/lib/site";
import { MockMachines } from "./MockMachines";
import { SectionHeading } from "./SectionHeading";

export function MachinesSection() {
  return (
    <section id="machines" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker="Machines"
          title="Run agents on your other computers"
          body="Add a spare computer or a cloud VM and use it like this Mac. Its projects and sessions sit in the same sidebar."
        />
        <div className="mt-12 grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
          <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-1">
            {MACHINE_POINTS.map((point) => (
              <li key={point.title} className="border-l border-white/14 pl-4">
                <h3 className="text-[15px] font-medium tracking-tight">{point.title}</h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">{point.body}</p>
              </li>
            ))}
          </ul>
          <MockMachines />
        </div>

        {/* Where the same sessions can be reached from. Another way in is another entry in PLACES. */}
        <dl className="mt-12 grid divide-y divide-white/8 rounded-2xl border border-white/8 sm:auto-cols-fr sm:grid-flow-col sm:divide-x sm:divide-y-0">
          {PLACES.map((place) => (
            <div key={place.title} className="px-5 py-4">
              <dt className="text-[14px] font-medium tracking-tight">{place.title}</dt>
              <dd className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{place.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
