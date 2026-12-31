/**
 * Compatibility shim for Wails v2-style runtime imports.
 * Delegates to @wailsio/runtime while preserving EventsOn(data) call shapes.
 */
import { Events, Browser, Window as WailsWindow } from "@wailsio/runtime";

const FILE_DROP_EVENT = "app:file-drop";

function unwrap(handler) {
  return (ev) => {
    if (ev && typeof ev === "object" && "data" in ev) {
      handler(ev.data);
      return;
    }
    handler(ev);
  };
}

function currentWindow() {
  return WailsWindow;
}

export function EventsOn(eventName, callback) {
  return Events.On(eventName, unwrap(callback));
}

export function EventsOnMultiple(eventName, callback, maxCallbacks) {
  return Events.OnMultiple(eventName, unwrap(callback), maxCallbacks);
}

export function EventsOnce(eventName, callback) {
  return Events.Once(eventName, unwrap(callback));
}

export function EventsOff(eventName, ...additionalEventNames) {
  Events.Off(eventName, ...additionalEventNames);
}

export function EventsEmit(eventName, ...data) {
  if (data.length === 0) {
    return Events.Emit(eventName);
  }
  if (data.length === 1) {
    return Events.Emit(eventName, data[0]);
  }
  return Events.Emit(eventName, data);
}

export function BrowserOpenURL(url) {
  return Browser.OpenURL(url);
}

export function WindowReloadApp() {
  return currentWindow().Reload();
}

export function WindowReload() {
  return currentWindow().Reload();
}

export function WindowToggleMaximise() {
  return currentWindow().ToggleMaximise();
}

export function WindowIsFullscreen() {
  return currentWindow().IsFullscreen();
}

export function WindowName() {
  return currentWindow().Name();
}

/**
 * v2-compatible file drop subscription.
 * Go emits app:file-drop { x, y, paths, folders } from WindowFilesDropped.
 */
export function OnFileDrop(callback, _useDropTarget) {
  return Events.On(FILE_DROP_EVENT, (ev) => {
    const data = ev && typeof ev === "object" && "data" in ev ? ev.data : ev;
    const x = Number(data?.x ?? 0);
    const y = Number(data?.y ?? 0);
    const paths = Array.isArray(data?.paths) ? data.paths : [];
    callback(x, y, paths, data?.folders === true);
  });
}

export function OnFileDropOff() {
  Events.Off(FILE_DROP_EVENT);
}
