import { Network } from "lucide-react";
import { projectAccent } from "@/lib/projectColors";
import { useUI } from "@/store/ui";
import { useTeamsData } from "./useTeams";

/** A team tab's label in a pane's tab strip: its name, kept current on rename. */
export function TeamTabTitle({ teamId }: { teamId: string }) {
  const { teams } = useTeamsData();
  const team = teams.find((t) => t.id === teamId);
  const color = useUI((s) => s.projects.find((p) => p.id === team?.projectId)?.color);
  const title = team?.title || "Team";
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left text-xs leading-4" title={title}>
      <Network
        className="size-3.5 shrink-0 text-muted-foreground"
        style={color ? { color: projectAccent(color) } : undefined}
      />
      <span className="min-w-0 flex-1 truncate">{title}</span>
    </span>
  );
}
