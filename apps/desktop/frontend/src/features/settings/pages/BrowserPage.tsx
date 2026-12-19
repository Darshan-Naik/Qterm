import { useState } from "react";
import { LogIn, Puzzle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBrowserExtensions } from "@/features/browser/browserExtrasApi";
import { ExtensionsDialog } from "@/features/browser/ExtensionsDialog";
import { ImportBrowserDialog } from "@/features/browser/ImportBrowserDialog";
import { BrowserPasswordsSection } from "@/features/browser-passwords";
import { OpenLinksRow } from "./OpenLinksRow";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";

export function BrowserPage() {
  const [importOpen, setImportOpen] = useState(false);
  const [extensionsOpen, setExtensionsOpen] = useState(false);
  const extensions = useBrowserExtensions();
  const enabledCount = extensions.filter((e) => e.enabled).length;

  return (
    <div>
      <PageTitle>Browser</PageTitle>

      <SectionLabel>Links</SectionLabel>
      <SettingCard>
        <OpenLinksRow />
      </SettingCard>

      <SectionLabel>External browser</SectionLabel>
      <SettingCard>
        <SettingRow
          title="Import from external browser"
          description="Copy sign-ins, passwords and history from Chrome, Arc, Brave, or Edge."
          control={
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-[12px]"
              onClick={() => setImportOpen(true)}
            >
              <LogIn className="size-3.5" />
              Import…
            </Button>
          }
        />
      </SettingCard>

      <BrowserPasswordsSection />

      <SectionLabel>Extensions</SectionLabel>
      <SettingCard>
        <SettingRow
          title="Browser extensions"
          description={
            extensions.length === 0
              ? "Install from the Chrome Web Store, import from Chrome, or load an unpacked folder."
              : `${enabledCount} of ${extensions.length} extension${extensions.length === 1 ? "" : "s"} enabled.`
          }
          control={
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-[12px]"
              onClick={() => setExtensionsOpen(true)}
            >
              <Puzzle className="size-3.5" />
              Manage…
            </Button>
          }
        />
      </SettingCard>

      <ImportBrowserDialog open={importOpen} onOpenChange={setImportOpen} />
      <ExtensionsDialog open={extensionsOpen} onOpenChange={setExtensionsOpen} />
    </div>
  );
}
