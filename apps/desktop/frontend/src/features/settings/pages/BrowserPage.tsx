import { OpenLinksRow } from "./OpenLinksRow";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";

export function BrowserPage() {
  return (
    <div>
      <PageTitle>Browser</PageTitle>
      <SectionLabel>Links</SectionLabel>
      <SettingCard>
        <OpenLinksRow />
      </SettingCard>
    </div>
  );
}
