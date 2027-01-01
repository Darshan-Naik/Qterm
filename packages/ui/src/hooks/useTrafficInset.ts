import { useEffect, useState } from "react";
import { EventsOn, WindowIsFullscreen, WindowName } from "../../wailsjs/runtime/runtime";

type WindowFullscreenPayload = {
  window?: string;
  fullscreen?: boolean;
};

/** True when macOS traffic lights are visible (windowed). False in fullscreen. */
export function useTrafficLightsVisible() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let alive = true;
    let myWindowName: string | null = null;
    let receivedEvent = false;

    const applyFullscreen = (fs: boolean) => {
      if (alive) setVisible(!fs);
    };

    const off = EventsOn("window:fullscreen", (payload: WindowFullscreenPayload | boolean) => {
      if (typeof payload === "boolean") {
        receivedEvent = true;
        applyFullscreen(payload);
        return;
      }
      if (!payload || typeof payload.fullscreen !== "boolean") return;
      if (payload.window) {
        if (myWindowName === null) {
          void WindowName()
            .then((name) => {
              if (!alive) return;
              myWindowName = name || "";
              if (!myWindowName || payload.window === myWindowName) {
                receivedEvent = true;
                applyFullscreen(Boolean(payload.fullscreen));
              }
            })
            .catch(() => undefined);
          return;
        }
        if (myWindowName && payload.window !== myWindowName) return;
      }
      receivedEvent = true;
      applyFullscreen(payload.fullscreen);
    });

    const sync = async () => {
      try {
        const [name, fs] = await Promise.all([
          WindowName().catch(() => ""),
          WindowIsFullscreen(),
        ]);
        if (!alive) return;
        myWindowName = name || "";
        if (!receivedEvent) applyFullscreen(Boolean(fs));
      } catch {
        if (alive && !receivedEvent) setVisible(true);
      }
    };

    void sync();

    return () => {
      alive = false;
      off?.();
    };
  }, []);

  return visible;
}

/** Keeps chrome clearance in sync with traffic lights / fullscreen. */
export function useTrafficInsetVar() {
  const lights = useTrafficLightsVisible();

  useEffect(() => {
    document.documentElement.toggleAttribute("data-fullscreen", !lights);
  }, [lights]);

  return lights;
}
