/** What a new team's lead may hire. `roleIds` null follows what the project is used to; empty means any role. */
export type TeamRoster = { roleIds: string[] | null; remember: boolean };

export const DEFAULT_TEAM_ROSTER: TeamRoster = { roleIds: null, remember: false };

/** The roles picked: the user's choice, else every role the project isn't used to leaving out. */
export function rosterRoleIds(
  roster: TeamRoster,
  roles: readonly { id: string }[],
  off: readonly string[]
): string[] {
  if (roster.roleIds) return roster.roleIds;
  const usual = roles.filter((r) => !off.includes(r.id)).map((r) => r.id);
  // Every role, or none that is still around: the lead may hire any.
  return usual.length === roles.length ? [] : usual;
}
