/**
 * The name to show once a computer is picked: its own, or none when it brings
 * none. What the user typed stays; what an earlier pick filled in doesn't.
 */
export function suggestedName(current: string, filled: string, own: string): string {
  return !current.trim() || current === filled ? own : current;
}
