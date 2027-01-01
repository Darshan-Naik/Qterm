import { uiStore } from "@/store/ui";
import type { SettingHit } from "./searchSettings";

const CONTROL =
  'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

/** Opens a search result's page and walks to its row in `scroller`, focused and lit for a moment. */
export function goToSetting({ page, rowId }: SettingHit, scroller: () => HTMLElement | null) {
  uiStore.set({ settingsPage: page.id });
  // Pages load as they are opened, and some rows only show once their data answers.
  const look = (tries: number) => {
    const row = scroller()?.querySelector<HTMLElement>(rowId ? `[data-settings-row="${rowId}"]` : "[data-settings-page]");
    if (!row) {
      if (tries > 0) window.setTimeout(() => look(tries - 1), 100);
      return;
    }
    if (rowId) {
      row.scrollIntoView({ block: "center" });
      row.classList.remove("row-arrive");
      void row.offsetWidth;
      row.classList.add("row-arrive");
      row.addEventListener("animationend", () => row.classList.remove("row-arrive"), { once: true });
    }
    row.querySelector<HTMLElement>(CONTROL)?.focus({ preventScroll: true });
  };
  window.setTimeout(() => look(15), 50);
}
