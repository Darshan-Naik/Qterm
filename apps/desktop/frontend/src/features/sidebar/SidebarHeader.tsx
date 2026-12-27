import { useEffect, useRef, useState } from "react";
import { Search, SquarePen } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { NEW_CHAT_TAB_ID, openNewChat } from "@/features/new-chat/newChatTab";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { AppMenuButton } from "./AppMenuButton";
import { useSidebarQueryRaw } from "./SidebarFilter";
import { SidebarSearch } from "./SidebarSearch";
import { FOCUS_SIDEBAR_SEARCH_EVENT } from "./sidebarSearchFocus";

const ICON_BUTTON =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:bg-muted/40 focus-visible:outline-none";

/** New, search folded to an icon until wanted, and the app menu. */
export function SidebarHeader() {
  const raw = useSidebarQueryRaw();
  const newChatActive = useUI((s) => s.splitTree === null || s.focusedSessionId === NEW_CHAT_TAB_ID);
  const keybindings = useUI((s) => s.keybindings);
  const [searchOpen, setSearchOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  // Stays open while it holds a query.
  const showSearch = searchOpen || raw.trim().length > 0;

  useEffect(() => {
    const onFocusSearch = () => {
      setSearchOpen(true);
      // Mounts (and the sidebar un-inerts) on the next frame when folded.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        })
      );
    };
    window.addEventListener(FOCUS_SIDEBAR_SEARCH_EVENT, onFocusSearch);
    return () => window.removeEventListener(FOCUS_SIDEBAR_SEARCH_EVENT, onFocusSearch);
  }, []);

  if (showSearch) {
    return <SidebarSearch inputRef={inputRef} onFold={() => setSearchOpen(false)} />;
  }

  return (
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        onClick={openNewChat}
        className={cn(
          "group/new flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 text-[13px] text-sidebar-foreground/90 transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none",
          newChatActive && "bg-muted/50 text-sidebar-foreground"
        )}
      >
        <SquarePen className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate">New</span>
        <Kbd className="ml-auto opacity-0 transition-opacity group-hover/new:opacity-100 group-focus-visible/new:opacity-100">
          {shortcutLabelFor("newChat", keybindings)}
        </Kbd>
      </button>
      <button
        type="button"
        aria-label="Search sessions"
        title="Search sessions"
        onClick={() => setSearchOpen(true)}
        className={ICON_BUTTON}
      >
        <Search className="size-4" />
      </button>
      <AppMenuButton />
    </div>
  );
}
