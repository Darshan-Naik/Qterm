import { Call } from "@wailsio/runtime";
import type { PasswordAnswer, PasswordImportResult, PasswordList } from "./types";

export async function listBrowserPasswords(): Promise<PasswordList> {
  const res = (await Call.ByName("main.App.BrowserPasswords")) as PasswordList | null;
  return {
    available: Boolean(res?.available),
    offerToSave: res?.offerToSave ?? true,
    accounts: res?.accounts ?? [],
    neverSites: res?.neverSites ?? [],
  };
}

export async function answerPasswordOffer(offerId: string, answer: PasswordAnswer): Promise<void> {
  await Call.ByName("main.App.BrowserPasswordAnswer", offerId, answer);
}

export async function removeBrowserPassword(id: string): Promise<void> {
  await Call.ByName("main.App.BrowserPasswordRemove", id);
}

export async function setOfferToSavePasswords(on: boolean): Promise<void> {
  await Call.ByName("main.App.BrowserPasswordsOfferToSave", on);
}

export async function allowPasswordSite(origin: string): Promise<void> {
  await Call.ByName("main.App.BrowserPasswordAllowSite", origin);
}

export async function copyBrowserPassword(id: string): Promise<void> {
  await Call.ByName("main.App.BrowserPasswordCopy", id);
}

export async function importExternalPasswords(
  browserId: string,
  profileDir: string,
): Promise<PasswordImportResult> {
  const res = (await Call.ByName(
    "main.App.BrowserImportPasswords",
    browserId,
    profileDir,
  )) as PasswordImportResult | null;
  return res ?? { ok: false, error: "Import failed." };
}
