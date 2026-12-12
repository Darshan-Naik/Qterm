import {
  CreateTeam,
  DefaultAdapterID,
  ListAgentCLIs,
  ListTeamRoles,
} from "../../../wailsjs/go/main/App";
import { focusSession } from "@/lib/sessions";
import { installedAdapters, type AgentCLIOption } from "./adapterLabels";

type RoleOpt = { id: string; name: string; label: string; enabled: boolean };

function pickAdapter(adapters: AgentCLIOption[], preferred: string, promptLabel: string): string {
  const chosen = preferred && adapters.some((a) => a.id === preferred) ? preferred : adapters[0]?.id || "";
  if (adapters.length <= 1) return chosen;
  const choices = adapters.map((a, i) => `${i + 1}) ${a.name || a.id}`).join("\n");
  const pick = window.prompt(`${promptLabel}\n${choices}\n\nEnter number`, "1");
  const idx = Math.max(1, Number(pick) || 1) - 1;
  return adapters[Math.min(idx, adapters.length - 1)]?.id || chosen;
}

function pickMemberRole(roles: RoleOpt[]): { role: string; roleId: string; name: string } | null {
  const hire = roles.filter((r) => r.name !== "lead" && r.enabled);
  if (hire.length === 0) return { role: "member", roleId: "", name: "" };
  if (hire.length === 1) {
    return { role: hire[0].name, roleId: hire[0].id, name: hire[0].label };
  }
  const choices = hire.map((r, i) => `${i + 1}) ${r.label}`).join("\n");
  const pick = window.prompt(`Member role:\n${choices}\n\nEnter number`, "1");
  const idx = Math.max(1, Number(pick) || 1) - 1;
  const role = hire[Math.min(idx, hire.length - 1)];
  return { role: role.name, roleId: role.id, name: role.label };
}

/** Prompt for a name and seats, then open the lead session. Returns the new team id. */
export async function promptCreateTeam(projectId = ""): Promise<string | null> {
  const title = window.prompt("Team name");
  if (!title?.trim()) return null;

  const [cliList, roleList] = await Promise.all([
    ListAgentCLIs().catch(() => []),
    ListTeamRoles().catch(() => []),
  ]);
  const adapters = installedAdapters((cliList as AgentCLIOption[]) || []);
  const roles = ((roleList as RoleOpt[]) || []).slice();

  let preferred = "";
  try {
    preferred = (await DefaultAdapterID()) || "";
  } catch {
    preferred = "";
  }
  const leadAdapter = pickAdapter(adapters, preferred, "Lead agent:");
  const gated = window.prompt("Hold at approval gates? (y/n)", "n");
  const approvalMode =
    (gated || "n").trim().toLowerCase().startsWith("y") ? "gated" : "autonomous";
  const members: { role: string; roleId?: string; name: string; adapterId: string }[] = [];
  const add = window.prompt("Add a member? (y/n)", adapters.length > 1 ? "y" : "n");
  if ((add || "n").trim().toLowerCase().startsWith("y")) {
    const seat = pickMemberRole(roles);
    const others = adapters.filter((a) => a.id !== leadAdapter);
    const pool = others.length > 0 ? others : adapters;
    const memberAdapter = pickAdapter(pool, pool[0]?.id || "", "Member agent:");
    members.push({
      role: seat?.role || "member",
      roleId: seat?.roleId || "",
      name: seat?.name || "",
      adapterId: memberAdapter,
    });
  }
  const team = await CreateTeam({
    title: title.trim(),
    projectId,
    approvalMode,
    lead: { role: "lead", name: "", adapterId: leadAdapter || "" },
    members,
  });
  if (team?.leadSessionId) focusSession(team.leadSessionId);
  return team?.id || null;
}
