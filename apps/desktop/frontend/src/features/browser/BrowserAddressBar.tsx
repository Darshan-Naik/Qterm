import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { FIELD, FLOATING } from "@/components/ui/surfaces";
import { displayUrl, matchHistory } from "./address";
import { useAddressFocus } from "./addressFocus";
import { useBrowserHistory } from "./history";
import { HistoryRow } from "./HistoryRow";
import { notifyOcclusionChange } from "./occlusion";

type BrowserAddressBarProps = {
  tabId?: string;
  shown?: boolean;
  url: string;
  onSubmit: (input: string) => void;
};

/** The address field: a URL or words to search, with pages visited to pick from. */
export function BrowserAddressBar({ tabId, shown = true, url, onSubmit }: BrowserAddressBarProps) {
  const address = url === "about:blank" ? "" : url;
  const [draft, setDraft] = useState(address);
  const [editing, setEditing] = useState(false);
  const [pick, setPick] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const history = useBrowserHistory(editing);
  useAddressFocus(inputRef, tabId, shown);

  useEffect(() => {
    if (!editing) setDraft(address);
  }, [address, editing]);

  // Only once something is typed: the page's own address isn't a search.
  const suggestions = editing && draft !== address ? matchHistory(history, draft) : [];
  const open = suggestions.length > 0;
  const picked = Math.min(pick, suggestions.length - 1);

  useEffect(() => {
    notifyOcclusionChange();
  }, [open]);

  const submit = (value: string) => {
    const text = value.trim();
    if (!text) return;
    setEditing(false);
    inputRef.current?.blur();
    onSubmit(text);
  };

  return (
    <div className="relative min-w-24 flex-1">
      <input
        ref={inputRef}
        value={editing ? draft : displayUrl(url)}
        onChange={(e) => {
          setDraft(e.target.value);
          setPick(-1);
        }}
        onFocus={(e) => {
          setEditing(true);
          setDraft(address);
          const target = e.currentTarget;
          requestAnimationFrame(() => target.select());
        }}
        onBlur={() => {
          setEditing(false);
          setPick(-1);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            submit(suggestions[picked]?.url ?? draft);
          } else if (e.key === "Escape") {
            e.preventDefault();
            setDraft(address);
            e.currentTarget.blur();
          } else if (e.key === "ArrowDown" && open) {
            e.preventDefault();
            setPick(Math.min(suggestions.length - 1, picked + 1));
          } else if (e.key === "ArrowUp" && open) {
            e.preventDefault();
            setPick(Math.max(-1, picked - 1));
          }
        }}
        placeholder="Search or type a URL"
        className={cn(FIELD, "block h-6 w-full px-2 font-mono text-xs placeholder:font-sans")}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-label="Address"
      />
      {open ? (
        <ul data-native-occluder="" className={cn(FLOATING, "absolute inset-x-0 top-full z-30 mt-1 overflow-hidden p-1")}>
          {suggestions.map((row, i) => (
            <HistoryRow key={row.url} row={row} picked={i === picked} onOpen={submit} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
