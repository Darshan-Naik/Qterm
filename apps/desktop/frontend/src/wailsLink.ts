import { Browser, Call, Events, Window } from "@wails/runtime";
import { setLink } from "@qterm/ui/engine/link";

// The app's own window. This is the one place that knows of Wails.
setLink({
  call: (method, args) =>
    typeof method === "number" ? Call.ByID(method, ...args) : Call.ByName(method, ...args),
  on: (name, hear) => Events.On(name, (event) => hear(event as { name: string; data: unknown })),
  emit: (name, data) => void (data === undefined ? Events.Emit(name) : Events.Emit(name, data)),
  openURL: (url) => Browser.OpenURL(url),
  window: {
    name: () => Window.Name(),
    isFullscreen: () => Window.IsFullscreen(),
    toggleMaximise: () => Window.ToggleMaximise(),
    reload: () => void Window.Reload(),
  },
});
