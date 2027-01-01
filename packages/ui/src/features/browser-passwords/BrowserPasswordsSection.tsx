import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { SETTINGS } from "@/features/settings/settingsCatalog";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { SettingSwitchRow } from "@/features/settings/ui/SettingSwitchRow";
import { NeverSiteRow } from "./NeverSiteRow";
import { SavedPasswordRow } from "./SavedPasswordRow";
import { filterAccounts } from "./passwordsModel";
import { setOfferToSavePasswords } from "./passwordsApi";
import { useBrowserPasswords } from "./useBrowserPasswords";

const SAVED = "Saved passwords";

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
        <SettingsGroup title="Passwords">
          <SettingRow title={SAVED} description="Needs the macOS keychain." />
        </SettingsGroup>
      </>
    );
  }

  return (
    <>
      <SettingsGroup title="Passwords">
        <SettingSwitchRow
          setting={SETTINGS.offerToSavePasswords}
          checked={data.offerToSave}
          onChange={setOfferToSavePasswords}
        />
      </SettingsGroup>

      {data.accounts.length > 0 ? (
        <>
          <SettingsGroup title="Saved passwords">
            {data.accounts.length >= SEARCH_FROM ? (
              <div className="px-4 pb-1 pt-3">
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search"
                  controlSize="sm"
                  aria-label="Search saved passwords"
                />
              </div>
            ) : null}
            <div className="divide-y divide-border/40">
              {accounts.map((a) => (
                <SavedPasswordRow key={a.id} account={a} />
              ))}
              {accounts.length === 0 ? (
                <div className="px-4 py-3 text-xs text-muted-foreground">No matches</div>
              ) : null}
            </div>
          </SettingsGroup>
        </>
      ) : null}

      {data.neverSites.length > 0 ? (
        <>
          <SettingsGroup title="Never saved">
            <div className="divide-y divide-border/40">
              {data.neverSites.map((o) => (
                <NeverSiteRow key={o} origin={o} />
              ))}
            </div>
          </SettingsGroup>
        </>
      ) : null}
    </>
  );
}
