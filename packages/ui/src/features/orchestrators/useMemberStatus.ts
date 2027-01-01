import { useCallback } from "react";
import { useUI } from "@/store/ui";
import { memberStatus, sameStatus, type MemberStatus } from "./memberStatus";
import type { Team } from "./team";
import type { OrchestratorMember } from "./useOrchestrators";

/** One member's status, live; drawn again only when what it says changes. */
export function useMemberStatus(team: Team<OrchestratorMember>, member: OrchestratorMember): MemberStatus {
  return useUI(
    useCallback((s) => memberStatus(team, member, s), [team, member]),
    sameStatus
  );
}
