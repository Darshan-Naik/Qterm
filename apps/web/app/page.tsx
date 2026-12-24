import { Hero } from "@/components/Hero";
import { PerformanceStrip } from "@/components/PerformanceStrip";
import { FeatureGrid } from "@/components/FeatureGrid";
import { QuietList } from "@/components/QuietList";
import { WorkspaceSection } from "@/components/WorkspaceSection";
import { ContributorGlanceSection } from "@/components/ContributorGlanceSection";
import { FaqSection } from "@/components/FaqSection";
import { DownloadSection } from "@/components/DownloadSection";
import { JsonLd } from "@/components/JsonLd";
import { HOME_FAQ } from "@/lib/faq";
import { faqPageLd } from "@/lib/seo";

export default async function HomePage() {
  return (
    <>
      <JsonLd data={faqPageLd(HOME_FAQ)} />
      <main>
        <Hero />
        <PerformanceStrip />
        <FeatureGrid />
        <QuietList />
        <WorkspaceSection />
        <ContributorGlanceSection />
        <FaqSection
          items={HOME_FAQ}
          title="Questions, answered"
          body="Clear answers on Qterm 2.0, supported coding agents, native Go performance, orchestrators, and code review on Mac."
        />
        <DownloadSection />
      </main>
    </>
  );
}
