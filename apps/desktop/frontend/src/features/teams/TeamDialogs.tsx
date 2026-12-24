import { useEffect, useState } from "react";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { TeamEditorDialog } from "./TeamEditorDialog";
import { TeamGateRequestDialog } from "./TeamGateRequestDialog";
import { refreshTeams, useTeamsData } from "./useTeams";

/** Open the New Team dialog, optionally pre-bound to a project. */
export function openNewTeam(projectId = "") {
  window.dispatchEvent(new CustomEvent("qterm:new-team", { detail: { projectId } }));
}

/** Open the Hold Approval Gate dialog for a team. */
export function openHoldTeamGate(teamId: string, teamTitle: string, askerSessionId: string) {
  window.dispatchEvent(
    new CustomEvent("qterm:hold-team-gate", { detail: { teamId, teamTitle, askerSessionId } })
  );
}

/** Mounted once in the shell to handle team creation and gate dialogs from any project row. */
export function TeamDialogs() {
  const { roles } = useTeamsData();
  const [editorProjectId, setEditorProjectId] = useState<string | null>(null);
  const [gateTarget, setGateTarget] = useState<{
    teamId: string;
    teamTitle: string;
    askerSessionId: string;
  } | null>(null);
  const { adapters, defaultAdapterId } = useInstalledAdapters(editorProjectId !== null, "crew");

  useEffect(() => {
    const onNew = (ev: Event) => {
      const detail = (ev as CustomEvent<{ projectId?: string }>).detail;
      setEditorProjectId(detail?.projectId || "");
    };
    const onGate = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ teamId?: string; teamTitle?: string; askerSessionId?: string }>
      ).detail;
      if (detail?.teamId && detail?.askerSessionId) {
        setGateTarget({
          teamId: detail.teamId,
          teamTitle: detail.teamTitle || "Team",
          askerSessionId: detail.askerSessionId,
        });
      }
    };
    window.addEventListener("qterm:new-team", onNew);
    window.addEventListener("qterm:hold-team-gate", onGate);
    return () => {
      window.removeEventListener("qterm:new-team", onNew);
      window.removeEventListener("qterm:hold-team-gate", onGate);
    };
  }, []);

  return (
    <>
      <TeamEditorDialog
        open={editorProjectId !== null}
        initialProjectId={editorProjectId ?? ""}
        adapters={adapters}
        defaultAdapterId={defaultAdapterId}
        roles={roles}
        onClose={() => setEditorProjectId(null)}
        onCreated={() => void refreshTeams()}
      />
      <TeamGateRequestDialog
        target={gateTarget}
        onClose={() => setGateTarget(null)}
        onCreated={() => void refreshTeams()}
      />
    </>
  );
}
