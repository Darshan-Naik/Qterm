import { AlertCircle } from "lucide-react";
import type { EmptyAction } from "@/components/ui/empty-state";
import { navigateTab, runTabCommand } from "./actions";
import { PagePlaceholder } from "./PagePlaceholder";
import type { BrowserTab } from "./types";

/** In place of a page that didn't load. */
export function BrowserLoadError({ tab }: { tab: BrowserTab }) {
  const failed = tab.failedUrl || tab.url;
  const actions: EmptyAction[] = [
    { id: "retry", label: "Try again", primary: true, onClick: () => void navigateTab(tab.id, failed) },
  ];
  // The page it was opened from is still there.
  if (failed !== tab.url && tab.url !== "about:blank") {
    actions.unshift({ id: "back", label: "Go back", onClick: () => runTabCommand(tab.id, "reload") });
  }
  return <PagePlaceholder icon={AlertCircle} title="This page didn't load" description={tab.error} actions={actions} />;
}
