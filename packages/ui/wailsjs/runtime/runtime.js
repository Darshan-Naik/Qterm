/** The page's events and window, over its link to the engine (src/engine/link.ts). */
import { link } from "../../src/engine/link.ts";

const FILE_DROP_EVENT = "app:file-drop";

export const EventsOn = (eventName, callback) => link().on(eventName, (event) => callback(event.data));

export function EventsEmit(eventName, ...data) {
  link().emit(eventName, data.length > 1 ? data : data[0]);
}

export const BrowserOpenURL = (url) => link().openURL(url);

export function WindowReloadApp() {
  const { window: own } = link();
  if (own) own.reload();
  else window.location.reload();
}

export const WindowToggleMaximise = () => void link().window?.toggleMaximise();

export const WindowIsFullscreen = async () => (await link().window?.isFullscreen()) ?? false;

export const WindowName = async () => (await link().window?.name()) ?? "browser";

/** Files from the system, by their paths: { x, y, paths, folders }. A browser gives no paths. */
let offFileDrop = null;

export function OnFileDrop(callback) {
  offFileDrop = link().on(FILE_DROP_EVENT, ({ data }) => {
    const paths = Array.isArray(data?.paths) ? data.paths : [];
    callback(Number(data?.x ?? 0), Number(data?.y ?? 0), paths, data?.folders === true);
  });
  return offFileDrop;
}

export function OnFileDropOff() {
  offFileDrop?.();
  offFileDrop = null;
}
