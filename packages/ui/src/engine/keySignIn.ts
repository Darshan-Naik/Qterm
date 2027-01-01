const TOKEN = "qterm.link";

/** The key in the address lets this page in, once. It is traded for one of its own. */
export async function keySignIn(): Promise<string> {
  const key = new URLSearchParams(location.hash.slice(1)).get("key");
  if (!key) return localStorage.getItem(TOKEN) ?? "";
  history.replaceState(null, "", location.pathname + location.search);
  const answer = await fetch("/engine/login", { method: "POST", body: JSON.stringify({ key }) });
  if (!answer.ok) return localStorage.getItem(TOKEN) ?? "";
  const { token } = (await answer.json()) as { token: string };
  localStorage.setItem(TOKEN, token);
  return token;
}

/** What was traded for is no good any more. */
export const forgetSignIn = (): void => localStorage.removeItem(TOKEN);
