export function EventsOn(eventName: string, callback: (...data: any[]) => void): () => void;
export function EventsOnMultiple(
  eventName: string,
  callback: (...data: any[]) => void,
  maxCallbacks: number,
): () => void;
export function EventsOnce(eventName: string, callback: (...data: any[]) => void): () => void;
export function EventsOff(eventName: string, ...additionalEventNames: string[]): void;
export function EventsEmit(eventName: string, ...data: any[]): void;
export function BrowserOpenURL(url: string): Promise<void>;
export function WindowReloadApp(): void;
export function WindowReload(): void;
export function WindowToggleMaximise(): void;
export function WindowIsFullscreen(): Promise<boolean>;
export function WindowName(): Promise<string>;
export function OnFileDrop(
  callback: (x: number, y: number, paths: string[], onlyFolders: boolean) => void,
  useDropTarget?: boolean,
): () => void;
export function OnFileDropOff(): void;
