import { Hero } from "@/components/Hero";
import { PerformanceStrip } from "@/components/PerformanceStrip";
import { ProvidersSection } from "@/components/ProvidersSection";
import { BotsTeamsSection } from "@/components/BotsTeamsSection";
import { NotchSpotlightSection } from "@/components/NotchSpotlightSection";
import { FeatureGrid } from "@/components/FeatureGrid";
import { AgentFirstSection } from "@/components/AgentFirstSection";
import { OpenSourceSection } from "@/components/OpenSourceSection";
import { ContributorGlanceSection } from "@/components/ContributorGlanceSection";
import { FaqSection } from "@/components/FaqSection";
import { DownloadSection } from "@/components/DownloadSection";
import { JsonLd } from "@/components/JsonLd";
import { HOME_FAQ } from "@/lib/faq";
import { faqPageLd } from "@/lib/seo";
import { SITE } from "@/lib/site";

export default async function HomePage() {
  return (
    <>
      <JsonLd data={faqPageLd(HOME_FAQ)} />
      <main>
        <Hero />
        <PerformanceStrip />
        <ProvidersSection />
        <BotsTeamsSection />
        <NotchSpotlightSection />
        <FeatureGrid />
        <AgentFirstSection />
        <OpenSourceSection />
        <ContributorGlanceSection />
        <FaqSection
          items={HOME_FAQ}
          title="Questions, answered"
          body={`Clear answers on Qterm ${SITE.version}, all 42 supported coding agents, MacBook notch replies, speed, orchestrators, and code review on Mac.`}
        />
        <DownloadSection />
      </main>
    </>
  );
}
