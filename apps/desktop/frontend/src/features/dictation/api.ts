import { Call } from "@wailsio/runtime";

export type DictationStatus = {
  available: boolean;
  supported: boolean;
  microphone: "granted" | "denied" | "not-asked" | string;
  speech: "granted" | "denied" | "not-asked" | string;
  onDevice: boolean;
  locale: string;
};

export type DictationStart = {
  ok: boolean;
  message?: string;
  denied?: "microphone" | "speech";
  status?: DictationStatus;
};

const byName = <T>(method: string, ...args: unknown[]) =>
  Call.ByName(`main.App.${method}`, ...args) as Promise<T>;

export const getDictationStatus = () => byName<DictationStatus>("GetDictationStatus");
export const requestDictationAccess = () => byName<DictationStatus>("RequestDictationAccess");
export const startDictation = () => byName<DictationStart>("StartDictation");
export const stopDictation = () => byName<void>("StopDictation");
export const dictationAvailable = () => byName<boolean>("DictationAvailable");
