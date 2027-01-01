import { appToolName } from "@/features/prompt/invocations";
import { useUI } from "@/store/ui";
import { ownToolTarget } from "./ownTools";
import type { ChatItem } from "./types";

/** What one of the app's own tools was used on, by the name it has in the app. "" for any other call. */
export function useOwnToolTarget(item: ChatItem): string {
  const own = appToolName(item.name) !== null;
  return useUI((s) =>
    own
      ? ownToolTarget(
          item,
          (id) => s.sessions.find((x) => x.id === id)?.name ?? s.projects.find((x) => x.id === id)?.name
        )
      : ""
  );
}
