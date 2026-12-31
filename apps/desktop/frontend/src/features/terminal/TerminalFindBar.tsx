import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import {
  clearSessionFind,
  findInSession,
  focusTerminal,
  onSessionFindResults,
} from "./terminalEntries";

export function TerminalFindBar({ sessionId }: { sessionId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const focusToken = useUI((s) => s.terminalFindFocusToken);
  const [q, setQ] = useState("");
  const [resultIndex, setResultIndex] = useState(-1);
  const [resultCount, setResultCount] = useState(0);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [sessionId, focusToken]);

  useEffect(() => {
    return () => clearSessionFind(sessionId);
  }, [sessionId]);

  useEffect(() => {
    return onSessionFindResults(sessionId, (ev) => {
      setResultIndex(ev.resultIndex);
      setResultCount(ev.resultCount);
    });
  }, [sessionId]);

  useEffect(() => {
    if (!q) {
      clearSessionFind(sessionId);
      setResultIndex(-1);
      setResultCount(0);
      return;
    }
    findInSession(sessionId, q, "next", { incremental: true });
  }, [q, sessionId]);

  const close = () => {
    clearSessionFind(sessionId);
    uiStore.set({ terminalFindOpen: false });
    focusTerminal(sessionId);
  };

  const next = () => {
    if (!q) return;
    findInSession(sessionId, q, "next");
  };

  const prev = () => {
    if (!q) return;
    findInSession(sessionId, q, "prev");
  };

  const label =
    !q || resultCount === 0
      ? resultCount === 0 && q
        ? "No results"
        : ""
      : `${Math.max(1, resultIndex + 1)}/${resultCount}`;

  return (
    <div
      className="absolute right-3 top-2 z-20 flex items-center gap-1 rounded-md border border-border bg-popover/95 px-1.5 py-1 shadow-md backdrop-blur"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find in terminal"
        aria-label="Find in terminal"
        className="h-6 w-44 rounded-sm bg-transparent px-1.5 text-xs text-foreground outline-none placeholder:text-muted-foreground/70"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close();
            return;
          }
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            if (e.shiftKey) prev();
            else next();
          }
        }}
      />
      <span
        className={cn(
          "min-w-[4.5rem] px-1 text-right text-meta tabular-nums text-muted-foreground",
          q && resultCount === 0 && "text-destructive"
        )}
      >
        {label}
      </span>
      <button
        type="button"
        className="rounded p-1 text-muted-foreground hover:bg-hover hover:text-foreground"
        onClick={prev}
        aria-label="Previous match"
      >
        <ChevronUp className="size-3.5" />
      </button>
      <button
        type="button"
        className="rounded p-1 text-muted-foreground hover:bg-hover hover:text-foreground"
        onClick={next}
        aria-label="Next match"
      >
        <ChevronDown className="size-3.5" />
      </button>
      <button
        type="button"
        className="rounded p-1 text-muted-foreground hover:bg-hover hover:text-foreground"
        onClick={close}
        aria-label="Close find"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
