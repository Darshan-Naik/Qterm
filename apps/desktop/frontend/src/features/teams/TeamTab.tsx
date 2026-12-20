import { TeamView } from "./TeamView";
import { useTeamsData } from "./useTeams";

/** A team's tab body, resolved from the live team list. */
export function TeamTab({ teamId, paneId }: { teamId: string; paneId: string }) {
  const { teams, loaded } = useTeamsData();
  const team = teams.find((t) => t.id === teamId);
  if (!team) {
    return (
      <div className="flex size-full items-center justify-center bg-panel text-[12.5px] text-muted-foreground">
        {loaded ? "This team is gone." : null}
      </div>
    );
  }
  return <TeamView team={team} paneId={paneId} />;
}
