import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useBrowserExtensions } from "@/features/browser/browserExtrasApi";
import { ExtensionsDialog } from "@/features/browser/ExtensionsDialog";
import { ImportBrowserDialog } from "@/features/browser/ImportBrowserDialog";
import { BrowserPasswordsSection } from "@/features/browser-passwords";
import { SETTINGS } from "../settingsCatalog";
import { SettingRow } from "../ui/SettingRow";
import { SettingsGroup } from "../ui/SettingsGroup";
import { OpenLinksRow } from "./OpenLinksRow";

/** Settings › Browser. */
export function BrowserPage() {
  const [importOpen, setImportOpen] = useState(false);
  const [extensionsOpen, setExtensionsOpen] = useState(false);
  const extensions = useBrowserExtensions();
  const on = extensions.filter((e) => e.enabled).length;

  return (
    <>
      <SettingsGroup>
        <OpenLinksRow />
        <SettingRow
          setting={SETTINGS.importBrowser}
          control={
            <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
              Import
            </Button>
          }
        />
        <SettingRow
          setting={SETTINGS.browserExtensions}
          description={extensions.length ? `${on} of ${extensions.length} on.` : undefined}
          control={
            <Button size="sm" variant="outline" onClick={() => setExtensionsOpen(true)}>
              Manage
            </Button>
          }
        />
      </SettingsGroup>

      <BrowserPasswordsSection />

      <ImportBrowserDialog open={importOpen} onOpenChange={setImportOpen} />
      <ExtensionsDialog open={extensionsOpen} onOpenChange={setExtensionsOpen} />
    </>
  );
}
