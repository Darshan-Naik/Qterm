import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { BrowserFind } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type BrowserFindBarProps = {
  tabId: string;
  focusToken?: number;
  onClose: () => void;
};

/** Find in page, on the page's own find (matches highlight in the page). */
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
    <div className="flex h-8 shrink-0 items-center gap-1 border-t border-border/40 px-2">
      <Input
        ref={inputRef}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setMissing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            find(e.shiftKey);
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
        placeholder="Find in page"
        className="h-6 min-w-0 flex-1 rounded-md border-border/50 bg-background/70 px-2 text-[12px]"
        aria-label="Find in page"
      />
      {missing ? <span className="shrink-0 text-[11px] text-muted-foreground">No matches</span> : null}
      <Button type="button" size="icon" variant="ghost" className="size-6" aria-label="Previous match" onClick={() => find(true)}>
        <ChevronUp className="size-3.5" />
      </Button>
      <Button type="button" size="icon" variant="ghost" className="size-6" aria-label="Next match" onClick={() => find(false)}>
        <ChevronDown className="size-3.5" />
      </Button>
      <Button type="button" size="icon" variant="ghost" className="size-6" aria-label="Close find" onClick={onClose}>
        <X className="size-3.5" />
      </Button>
    </div>
  );
}
