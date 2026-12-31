import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { BrowserFind } from "../../../wailsjs/go/main/App";
import { IconButton } from "@/components/ui/icon-button";
import { FIELD } from "@/components/ui/surfaces";
import { cn } from "@/lib/utils";

type BrowserFindBarProps = {
  tabId: string;
  focusToken?: number;
  onClose: () => void;
};

/**
 * Find in page, on the page's own find. A row of its own, not the bar the other
 * views float: a page is drawn over anything on top of it. Matches aren't
 * counted, as the page doesn't say.
 */
export function BrowserFindBar({ tabId, focusToken = 0, onClose }: BrowserFindBarProps) {
  const [text, setText] = useState("");
  const [missing, setMissing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusToken]);

  const find = (backwards: boolean) => {
    if (!text.trim()) return;
    void BrowserFind(tabId, text, backwards)
      .then((found) => setMissing(!found))
      .catch(() => setMissing(true));
  };

  return (
    <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border/60 px-2">
      <input
        ref={inputRef}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setMissing(false);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            find(e.shiftKey);
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
        placeholder="Find in page"
        aria-label="Find in page"
        className={cn(FIELD, "h-6 min-w-0 flex-1 px-2 text-xs")}
      />
      <span aria-live="polite" className="shrink-0 text-meta text-muted-foreground">
        {missing ? "No results" : ""}
      </span>
      <IconButton label="Previous match (⇧↵)" disabled={!text.trim()} onClick={() => find(true)}>
        <ChevronUp />
      </IconButton>
      <IconButton label="Next match (↵)" disabled={!text.trim()} onClick={() => find(false)}>
        <ChevronDown />
      </IconButton>
      <IconButton label="Close (Esc)" onClick={onClose}>
        <X />
      </IconButton>
    </div>
  );
}
