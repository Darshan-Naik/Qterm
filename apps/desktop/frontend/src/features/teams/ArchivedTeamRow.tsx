import { Network, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DeleteTeam, SetTeamArchived } from "../../../wailsjs/go/main/App";
import { WithTooltip } from "@/components/ui/tooltip";
import { confirm } from "@/lib/confirm";
import { refreshTeams, type TeamItem } from "./useTeams";

const fail = (fallback: string) => (e: unknown) =>
  toast.error(String((e as { message?: string })?.message || e || fallback));

/** One archived team in the sidebar archive: restore or delete on hover. */
export function ArchivedTeamRow({ team }: { team: TeamItem }) {
  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete team "${team.title}"?`,
      description: "The team and its member sessions will be removed.",
      confirmLabel: "Delete team",
      destructive: true,
    });
    if (!ok) return;
    void DeleteTeam(team.id)
      .then(() => refreshTeams())
      .catch(fail("Could not delete team"));
  };
  return (
    <div className="group/arch relative flex items-center gap-2 rounded-md px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
      <Network className="size-3 shrink-0 opacity-70" />
      <span className="min-w-0 flex-1 truncate" title={team.title}>
        {team.title}
      </span>
      <span className="shrink-0 text-[10px] text-muted-foreground/40 transition-opacity group-hover/arch:opacity-0 group-focus-within/arch:opacity-0">
        Team
      </span>
      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity group-hover/arch:opacity-100 group-focus-within/arch:opacity-100">
        <WithTooltip label="Restore">
          <button
            type="button"
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            aria-label="Restore team"
            onClick={() =>
              void SetTeamArchived(team.id, false)
                .then(() => refreshTeams())
                .catch(fail("Could not restore team"))
            }
          >
            <RotateCcw className="size-3" />
          </button>
        </WithTooltip>
        <WithTooltip label="Delete forever">
          <button
            type="button"
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-destructive"
            aria-label="Delete team forever"
            onClick={() => void onDelete()}
          >
            <Trash2 className="size-3" />
          </button>
        </WithTooltip>
      </div>
    </div>
  );
}
