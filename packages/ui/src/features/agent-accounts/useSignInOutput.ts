import { useEffect, useState } from "react";
import { terminalText } from "@/lib/terminalText";
import { GetScrollback } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

const KEPT = 12_000;

/** What a sign-in's terminal has said, and whether it has closed. */
export function useSignInOutput(sessionId: string): { output: string; closed: boolean } {
  const [said, setSaid] = useState({ output: "", closed: false });
  useEffect(() => {
    setSaid({ output: "", closed: false });
    if (!sessionId) return;
    let on = true;
    let before = "";
    let since = "";
    const show = () => on && setSaid((s) => ({ ...s, output: (before + since).slice(-KEPT) }));
    const offData = EventsOn("pty:data", (event: { sessionId?: string; data?: string }) => {
      if (event?.sessionId !== sessionId || !event.data) return;
      since += terminalText(event.data);
      show();
    });
    const offExit = EventsOn("pty:exit", (event: { sessionId?: string }) => {
      if (event?.sessionId === sessionId) setSaid((s) => ({ ...s, closed: true }));
    });
    // What it said before this was listening.
    void GetScrollback(sessionId)
      .then((snapshot) => {
        const data = (snapshot as { data?: string } | null)?.data;
        if (!data || since) return;
        before = terminalText(data);
        show();
      })
      .catch(() => undefined);
    return () => {
      on = false;
      offData();
      offExit();
    };
  }, [sessionId]);
  return said;
}
