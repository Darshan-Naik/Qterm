import { Hero } from "@/components/Hero";
import { MachinesSection } from "@/components/MachinesSection";
import { ProvidersSection } from "@/components/ProvidersSection";
import { SharedSection } from "@/components/SharedSection";
import { BotsTeamsSection } from "@/components/BotsTeamsSection";
import { FeatureGrid } from "@/components/FeatureGrid";
import { OpenSourceSection } from "@/components/OpenSourceSection";
import { FaqSection } from "@/components/FaqSection";
import { DownloadSection } from "@/components/DownloadSection";
import { JsonLd } from "@/components/JsonLd";
import { HOME_FAQ } from "@/lib/faq";
import { faqPageLd } from "@/lib/seo";

export default function HomePage() {
  return (
    <>
      <JsonLd data={faqPageLd(HOME_FAQ)} />
      <main>
        <Hero />
        <MachinesSection />
        <ProvidersSection />
        <SharedSection />
        <BotsTeamsSection />
        <FeatureGrid />
        <OpenSourceSection />
        <FaqSection
          items={HOME_FAQ}
          title="Questions, answered"
          body="Agents, other computers, sign-ins, permissions and cost."
        />
        <DownloadSection />
      </main>
    </>
  );
}
