/** Who last had something to say, of those on the team now. */
export function latestActor(
  messages: readonly { fromSessionId: string }[],
  members: readonly { sessionId: string; state?: string }[]
): string | null {
  const here = new Set(members.filter((m) => m.state !== "dismissed").map((m) => m.sessionId));
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (here.has(messages[i].fromSessionId)) return messages[i].fromSessionId;
  }
  return null;
}
