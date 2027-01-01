import { useEffect } from "react";
import { AppExtensionsAssetBase } from "./api";
import { refreshExtensions, setAssetBase, subscribeExtensions } from "./store";

/** Bootstrap asset base URL + keep the extension list warm. */
export function useExtensionRuntime() {
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const base = await AppExtensionsAssetBase();
        if (cancelled) return;
        setAssetBase(base?.url || "", base?.token || "");
      } catch {
        // Host not ready yet; chips/sidebar stay empty until it is.
      }
      if (!cancelled) void refreshExtensions();
    })();
    const unsub = subscribeExtensions(() => {});
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);
}
