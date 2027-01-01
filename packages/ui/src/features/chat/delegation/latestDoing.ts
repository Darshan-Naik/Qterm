import { stripInlineMarkdown } from "../../../lib/inlineMarkdown.ts";
import { appToolName } from "../../prompt/invocations.ts";
import type { ChatItem } from "../types.ts";

/** What an agent is doing right now: the step it is on, else the last thing it said. */
export function latestDoing(items: ChatItem[] | undefined): string {
  const item = items?.at(-1);
  switch (item?.kind) {
    case "tool":
      return [appToolName(item.name || "") ?? item.name, item.summary].filter(Boolean).join(" ");
    case "thinking":
      return "Thinking";
    case "assistant":
      return stripInlineMarkdown((item.text || "").trim().split("\n").pop() ?? "");
    default:
      return "";
  }
}
