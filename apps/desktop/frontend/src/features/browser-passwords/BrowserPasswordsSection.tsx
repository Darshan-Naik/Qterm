import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SectionLabel } from "@/features/settings/ui/SectionLabel";
import { SettingCard } from "@/features/settings/ui/SettingCard";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { NeverSiteRow } from "./NeverSiteRow";
import { SavedPasswordRow } from "./SavedPasswordRow";
import { filterAccounts } from "./passwordsModel";
import { setOfferToSavePasswords } from "./passwordsApi";
import { useBrowserPasswords } from "./useBrowserPasswords";

// A search box once the list is long enough to need one.
const SEARCH_FROM = 8;

/** Settings › Browser: saving sign-ins, what's saved, and sites set to never. */
export function BrowserPasswordsSection() {
  const q = useBrowserPasswords();
  const data = q.data;
  const [query, setQuery] = useState("");
  const accounts = useMemo(() => filterAccounts(data?.accounts ?? [], query), [data?.accounts, query]);
  if (!data) return null;
  if (!data.available) {
    return (
      <>
        <SectionLabel>Passwords</SectionLabel>
        <SettingCard>
          <SettingRow title="Saved passwords" description="Needs the macOS keychain." control={null} />
        </SettingCard>
      </>
    );
  }

  return (
    <>
      <SectionLabel>Passwords</SectionLabel>
      <SettingCard>
        <SettingRow
          title="Offer to save passwords"
          description="Ask after signing in to a site."
          control={
            <Switch
              checked={data.offerToSave}
              onCheckedChange={(on) => void setOfferToSavePasswords(on)}
            />
          }
        />
      </SettingCard>

      {data.accounts.length > 0 ? (
        <>
          <SectionLabel>Saved passwords</SectionLabel>
          <SettingCard>
            {data.accounts.length >= SEARCH_FROM ? (
              <div className="px-4 pb-1 pt-3">
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search"
                  className="h-7 text-[12px]"
                  aria-label="Search saved passwords"
                />
              </div>
            ) : null}
            <div className="divide-y divide-border/40">
              {accounts.map((a) => (
                <SavedPasswordRow key={a.id} account={a} />
              ))}
              {accounts.length === 0 ? (
                <div className="px-4 py-3 text-[12px] text-muted-foreground">No matches</div>
              ) : null}
            </div>
          </SettingCard>
        </>
      ) : null}

      {data.neverSites.length > 0 ? (
        <>
          <SectionLabel>Never saved</SectionLabel>
          <SettingCard>
            <div className="divide-y divide-border/40">
              {data.neverSites.map((o) => (
                <NeverSiteRow key={o} origin={o} />
              ))}
            </div>
          </SettingCard>
        </>
      ) : null}
    </>
  );
}
