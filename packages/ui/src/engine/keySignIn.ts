const TOKEN = "qterm.link";

/** The key in the address lets this page in, once. It is traded for one of its own. */
export async function keySignIn(): Promise<string> {
  const had = localStorage.getItem(TOKEN) ?? "";
  const key = new URLSearchParams(location.hash.slice(1)).get("key");
  if (!key) return had;
  history.replaceState(null, "", location.pathname + location.search);
  // With what it had until now, a device that scans again stays the same one.
  const answer = await fetch("/engine/login", { method: "POST", body: JSON.stringify({ key, had }) }).catch(() => null);
  if (!answer?.ok) return had;
  const { token } = (await answer.json()) as { token: string };
  localStorage.setItem(TOKEN, token);
  return token;
}

/** What was traded for is no good any more. Another tab may have signed in anew since. */
export function forgetSignIn(token: string): void {
  if (localStorage.getItem(TOKEN) === token) localStorage.removeItem(TOKEN);
}
