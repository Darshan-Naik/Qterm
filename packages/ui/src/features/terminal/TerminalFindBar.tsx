import { useCallback, useEffect, useState } from "react";
import { FindBar } from "@/components/ui/find-bar";
import { uiStore, useUI } from "@/store/ui";
import {
  clearSessionFind,
  findInSession,
  focusTerminal,
  onSessionFindResults,
} from "./terminalEntries";

export function TerminalFindBar({ sessionId }: { sessionId: string }) {
  const focusToken = useUI((s) => s.terminalFindFocusToken);
  const [q, setQ] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [regex, setRegex] = useState(false);
  const [resultIndex, setResultIndex] = useState(-1);
  const [resultCount, setResultCount] = useState(0);

  useEffect(() => {
    return () => clearSessionFind(sessionId);
  }, [sessionId]);

  useEffect(() => {
    return onSessionFindResults(sessionId, (ev) => {
      setResultIndex(ev.resultIndex);
      setResultCount(ev.resultCount);
    });
  }, [sessionId]);

  // @xterm/addon-search caches decoration counts by term alone, so clear
  // decorations before re-running whenever options change or counts go stale.
  useEffect(() => {
    clearSessionFind(sessionId);
    if (!q) {
      setResultIndex(-1);
      setResultCount(0);
      return;
    }
    if (!findInSession(sessionId, q, "next", { caseSensitive, regex, incremental: true })) {
      setResultIndex(-1);
      setResultCount(0);
    }
  }, [q, caseSensitive, regex, sessionId]);

  const close = useCallback(() => {
    clearSessionFind(sessionId);
    uiStore.set({ terminalFindOpen: false });
    focusTerminal(sessionId);
  }, [sessionId]);

  const step = useCallback(
    (by: 1 | -1) => {
      if (!q) return;
      findInSession(sessionId, q, by === 1 ? "next" : "prev", { caseSensitive, regex });
    },
    [q, caseSensitive, regex, sessionId]
  );

  return (
    <FindBar
      placeholder="Find in terminal"
      query={q}
      current={resultIndex}
      count={resultCount}
      focusToken={focusToken}
      onQuery={setQ}
      onStep={step}
      onClose={close}
      matchCase={{ on: caseSensitive, toggle: () => setCaseSensitive((v) => !v) }}
      regex={{ on: regex, toggle: () => setRegex((v) => !v) }}
    />
  );
}
