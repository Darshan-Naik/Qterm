import type { PasswordAccount, PasswordImportResult } from "./types";

/** A site as people read it: no scheme, no "www.". */
export function siteLabel(origin: string): string {
  return origin.replace(/^https?:\/\//, "").replace(/^www\./, "");
}

/** Saved accounts filtered by a search over site and username. */
export function filterAccounts(accounts: PasswordAccount[], query: string): PasswordAccount[] {
  const q = query.trim().toLowerCase();
  if (!q) return accounts;
  return accounts.filter(
    (a) => siteLabel(a.origin).toLowerCase().includes(q) || a.username.toLowerCase().includes(q),
  );
}

/** The toast line for a finished password import. */
export function importSummary(res: PasswordImportResult, browserName: string): string {
  const n = res.imported ?? 0;
  const line = `Imported ${n} password${n === 1 ? "" : "s"} from ${browserName}`;
  if (!res.undecryptable) return line;
  return `${line}, ${res.undecryptable} couldn't be read`;
}

/** The offer bar's question. */
export function offerQuestion(origin: string, update: boolean): string {
  return update
    ? `Update the saved password for ${siteLabel(origin)}?`
    : `Save the password for ${siteLabel(origin)}?`;
}
