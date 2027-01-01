/** The id of an agent's own login, which it had before any account was added. */
export const OWN_ACCOUNT = "own";

/** One of the accounts an agent can work on. */
export type AgentAccount = {
  id: string;
  adapterId: string;
  /** What the user calls it. */
  name?: string;
  signedIn: boolean;
  email?: string;
  org?: string;
  plan?: string;
  /** New sessions run on it. */
  active: boolean;
  /** Open sessions that run on it. */
  sessions: number;
  problem?: string;
};

/** What to call an account: the user's name for it, else who is signed in. */
export function accountName(account: AgentAccount): string {
  if (account.name) return account.name;
  if (account.email) return account.org ? `${account.email} (${account.org})` : account.email;
  return account.id === OWN_ACCOUNT ? "Main account" : account.signedIn ? "Account" : "New account";
}

/** Who and what an account is, on the line under its name. */
export function accountAbout(account: AgentAccount): string {
  if (account.problem) return account.problem;
  if (!account.signedIn) return "Not signed in";
  const plan = account.plan ? account.plan[0].toUpperCase() + account.plan.slice(1) : "";
  return [account.name ? account.email : "", account.name ? account.org : "", plan].filter(Boolean).join(" · ") || "Signed in";
}

/** Accounts signed in as the same person as an earlier one: no more use than it alone. */
export function repeatedAccounts(accounts: readonly AgentAccount[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const again = new Set<string>();
  for (const { id, email, org, signedIn } of accounts) {
    if (!signedIn || !email) continue;
    const who = `${email}\n${org ?? ""}`;
    if (seen.has(who)) again.add(id);
    seen.add(who);
  }
  return again;
}
