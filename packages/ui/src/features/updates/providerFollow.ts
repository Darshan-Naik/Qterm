import type { ProviderUpdate } from "../provider-updates/types.ts";

/** What the toast about agent updates does next. */
export type FollowStep =
  | { kind: "progress"; title: string }
  | { kind: "done"; ok: boolean; title: string; description?: string }
  | { kind: "gone" };

const running = ({ run }: ProviderUpdate) => run.status === "queued" || run.status === "running";
const names = (list: ProviderUpdate[]) => list.map((p) => p.displayName).join(", ");

/**
 * Tells the agent updates an app update left for after its restart, until they
 * end. Background ones and those run from Settings are never said. Each call
 * takes the latest list and answers only when the toast has to change: the
 * list arrives per line of output.
 */
export function providerFollower() {
  // The title on screen, or null while nothing is being updated.
  let shown: string | null = null;
  let closed = false;
  return {
    /** Closing the toast only stops the telling. */
    close: () => {
      closed = true;
    },
    next(list: ProviderUpdate[]): FollowStep | null {
      const ours = list.filter((p) => p.run.afterAppUpdate);
      const busy = ours.filter(running);
      if (busy.length > 0) {
        const title = busy.length === 1 ? `Updating ${busy[0].displayName}…` : `Updating ${busy.length} providers…`;
        if (closed || title === shown) return null;
        shown = title;
        return { kind: "progress", title };
      }
      if (shown === null) return null;
      shown = null;
      if (closed) {
        closed = false;
        return null;
      }
      const failed = ours.filter((p) => p.run.status === "failed");
      if (failed.length > 0) {
        return {
          kind: "done",
          ok: false,
          title: `Couldn't update ${names(failed)}`,
          description: failed.length === 1 ? failed[0].run.message : undefined,
        };
      }
      const updated = ours.filter((p) => p.run.status === "succeeded");
      if (updated.length === 0) return { kind: "gone" };
      return { kind: "done", ok: true, title: `${names(updated)} ${updated.length === 1 ? "is" : "are"} up to date` };
    },
  };
}
