import { useCallback, useEffect, useRef, useState } from "react";
import type { Status } from "@bindings/qterm/internal/phonedoor/models.js";
import { PhoneAccess } from "../../../../wailsjs/go/main/App";
import { EventsOn } from "../../../../wailsjs/runtime/runtime";

/** How using this Qterm from a phone stands, asked again whenever it may have changed. */
export function usePhoneAccess(): { status: Status | null; read: () => Promise<void> } {
  const [status, setStatus] = useState<Status | null>(null);
  const asked = useRef(0);
  const read = useCallback(async () => {
    const turn = ++asked.current;
    const next = await PhoneAccess().catch(() => null);
    // A slow answer must not undo a later one.
    if (next && turn === asked.current) setStatus(next);
  }, []);
  useEffect(() => {
    void read();
    const off = EventsOn("phone:changed", () => void read());
    // Back from installing Tailscale, or from its admin page.
    const onFocus = () => void read();
    window.addEventListener("focus", onFocus);
    return () => {
      off();
      window.removeEventListener("focus", onFocus);
    };
  }, [read]);
  return { status, read };
}
