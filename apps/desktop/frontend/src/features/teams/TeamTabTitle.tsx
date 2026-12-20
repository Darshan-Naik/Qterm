import { Network } from "lucide-react";
import { useTeamsData } from "./useTeams";

/** A team tab's label in a pane's tab strip: its name, kept current on rename. */
export function TeamTabTitle({ teamId }: { teamId: string }) {
  const { teams } = useTeamsData();
  const title = teams.find((t) => t.id === teamId)?.title || "Team";
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left text-xs leading-4" title={title}>
      <Network className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{title}</span>
    </span>
  );
}
