import {
  DictationAvailable,
  GetDictationStatus,
  RequestDictationAccess,
  StartDictation,
  StopDictation,
} from "../../../wailsjs/go/main/App";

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

export const getDictationStatus = () => GetDictationStatus() as Promise<DictationStatus>;
export const requestDictationAccess = () => RequestDictationAccess() as Promise<DictationStatus>;
export const startDictation = () => StartDictation() as Promise<DictationStart>;
export const stopDictation = () => StopDictation() as Promise<void>;
export const dictationAvailable = () => DictationAvailable() as Promise<boolean>;
