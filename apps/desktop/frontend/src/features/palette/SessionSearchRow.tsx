import { ProjectDot } from "@/components/project";
import { MatchText } from "@/components/ui/match-text";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { ProjectInfo, SessionInfo } from "@/store/ui";
import { Source, type Hit } from "../../../bindings/qterm/internal/sessionsearch/models";

/** A session found: its name, and under it who said the words and what was around them. */
export function SessionSearchRow({
  session,
  hit,
  agent,
  project,
  age,
  archived,
}: {
  session: SessionInfo;
  /** Absent for one that is listed without a search. */
  hit?: Hit;
  agent: string;
  project?: ProjectInfo;
  age: string;
  archived: boolean;
}) {
  const named = hit?.source === Source.SourceTitle;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <div className="flex items-center gap-2">
        <AgentIcon agent={agent} />
        <span className="min-w-0 truncate">
          {named ? <MatchText text={hit.text} indexes={hit.indexes ?? undefined} /> : session.name}
        </span>
        {archived ? <span className="shrink-0 text-[10px] text-muted-foreground">archived</span> : null}
        <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-3 text-[11px] text-muted-foreground">
          {project ? <ProjectDot color={project.color} className="size-2" /> : null}
          <span className="max-w-32 truncate">{project?.name ?? "Home"}</span>
          <span className="w-8 text-right tabular-nums">{age}</span>
        </span>
      </div>
      {hit && !named ? (
        <div className="flex gap-1.5 pl-[22px] text-[11.5px] text-muted-foreground">
          <span className="shrink-0 text-foreground/70">{hit.source === Source.SourcePrompt ? "You" : "Agent"}</span>
          <span className="min-w-0 truncate">
            <MatchText text={hit.text} indexes={hit.indexes ?? undefined} />
          </span>
        </div>
      ) : null}
    </div>
  );
}
