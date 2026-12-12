import { Hero } from "@/components/Hero";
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
        <FeatureGrid />
        <QuietList />
        <WorkspaceSection />
        <ContributorGlanceSection />
        <FaqSection
          items={HOME_FAQ}
          title="Agent harness, answered"
          body="Short answers on what an agent harness is, and how Qterm runs projects, sessions, chat, and terminal on Mac."
        />
        <DownloadSection />
      </main>
    </>
  );
}
