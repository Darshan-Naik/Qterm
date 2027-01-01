import { ChipFace, chipClass } from "./ChipFace";
import { knownPullRequest, tagName } from "./promptSources";
import type { PromptToken } from "./tokens";

/** The name a tag goes by now, where the app has listed it; else the one it was tagged under. */
function nameOf({ kind, id = "", label }: PromptToken): { name: string; color?: string } {
  if (kind === "session" || kind === "project" || kind === "agent") return tagName(kind, id) ?? { name: label };
  const pr = kind === "pr" ? knownPullRequest(id) : undefined;
  return { name: pr ? `${label} ${pr.title}` : label };
}

/** A tag for a page that loads none of the app: it shows what it is and opens nothing. */
export function PlainTokenChip({ token }: { token: PromptToken }) {
  const { name, color } = nameOf(token);
  return (
    <span title={token.path ?? name} className={chipClass(token.kind)}>
      <ChipFace kind={token.kind} label={name} color={color} />
    </span>
  );
}
