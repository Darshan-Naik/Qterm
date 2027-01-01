import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { motion, useIsPresent } from "motion/react";
import { Kbd } from "@/components/ui/kbd";
import { arrive } from "@/lib/motion";
import { isTouch, useNarrow } from "@/lib/narrow";
import { matchShortcut } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { closeSettings, uiStore, useUI } from "@/store/ui";
import { settingsNavItem } from "./nav";
import { SettingsPageBody, warmSettingsPages } from "./SettingsPageBody";
import { SettingsSidebar } from "./SettingsSidebar";

/** A dialog or a menu over the page keeps its own keys. */
const overlaid = () =>
  document.querySelector(':is([role="dialog"], [role="menu"], [role="listbox"]):not([data-state="closed"])') !== null;

/**
 * Settings, over the workspace. There is no Save: everything applies as it is
 * changed, so leaving is Back, Escape or the key that closes a tab.
 */
export function SettingsMode() {
  const page = useUI((s) => s.settingsPage);
  const { label, description } = settingsNavItem(page);
  const searchRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // A phone has room for the list of pages or for one of them, and Back goes between.
  const narrow = useNarrow();
  const [listing, setListing] = useState(page === "general");
  const shownPage = useRef(page);
  useEffect(() => {
    if (shownPage.current !== page) setListing(false);
    shownPage.current = page;
  }, [page]);
  const back = () => (narrow && !listing ? setListing(true) : closeSettings());

  // False once it is left, while it fades out over a workspace that has the keys again.
  const here = useIsPresent();

  useEffect(warmSettingsPages, []);

  // Typing finds a setting at once; leaving gives focus back to what had it.
  useEffect(() => {
    if (!here) return;
    const before = document.activeElement;
    if (!isTouch()) searchRef.current?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, [here]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [page]);

  useEffect(() => {
    if (!here) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || overlaid()) return;
      const id = matchShortcut(e, uiStore.get().keybindings);
      if (id === "closePane") closeSettings();
      else if (id === "findInTerminal") {
        // From inside a page with a search of its own that one first, then this one.
        const own = scrollRef.current?.querySelector<HTMLInputElement>("[data-settings-toolbar] input");
        const inPage = scrollRef.current?.contains(document.activeElement);
        const box = own && inPage && document.activeElement !== own ? own : searchRef.current;
        box?.focus();
        box?.select();
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [here]);

  return (
    <section
      aria-label="Settings"
      inert={!here}
      className="flex h-full min-h-0 w-full min-w-0 flex-col bg-panel text-foreground"
    >
      <header
        className="relative flex h-[var(--titlebar-height)] shrink-0 items-center border-b border-border/60 bg-titlebar pr-3 transition-[padding] duration-200 ease-out titlebar-drag"
        style={{ paddingLeft: "var(--traffic-inset)" }}
        onDoubleClick={handleTitlebarDoubleClick}
      >
        <button
          type="button"
          className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring titlebar-no-drag"
          onClick={back}
        >
          <ArrowLeft className="size-3.5" />
          Back
          <Kbd>Esc</Kbd>
        </button>
        <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 select-none text-xs font-medium text-foreground/80">
          Settings
        </span>
      </header>

      <div className="flex min-h-0 min-w-0 flex-1">
        <SettingsSidebar
          searchRef={searchRef}
          scroller={scrollRef}
          onPicked={() => setListing(false)}
          className={listing ? undefined : "narrow:hidden"}
        />
        <div ref={scrollRef} className={cn("min-w-0 flex-1 overflow-y-auto", listing && "narrow:hidden")}>
          {/* One column for every page, so nothing shifts when the page changes. */}
          <motion.div
            key={page}
            initial={arrive.initial}
            animate={arrive.animate}
            transition={arrive.transition}
            className="mx-auto w-full max-w-4xl px-6 pb-12 pt-7 narrow:px-3 narrow:pt-4"
          >
            <header className="mb-6">
              <h1 className="text-lg font-semibold tracking-tight">{label}</h1>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
            </header>
            <div data-settings-page={page} className="flex flex-col gap-6">
              <SettingsPageBody id={page} />
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
