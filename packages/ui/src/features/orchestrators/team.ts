// Who reports to whom in a team. Pure, for the graph, the sidebar and the statuses.

type Seat = { sessionId: string; reportsTo?: string };

export type Team<M extends Seat = Seat> = {
  members: readonly M[];
  /** Each boss's own reports, in the order they were hired. */
  reports: ReadonlyMap<string, readonly M[]>;
};

/** Anyone whose boss isn't named, or isn't here any more, reports to the lead. */
export function teamOf<M extends Seat>(members: readonly M[], leadId?: string): Team<M> {
  const ids = new Set(members.map((m) => m.sessionId));
  const reports = new Map<string, M[]>();
  for (const m of members) {
    if (m.sessionId === leadId) continue;
    const named = m.reportsTo && m.reportsTo !== m.sessionId && ids.has(m.reportsTo) ? m.reportsTo : leadId;
    if (!named || !ids.has(named)) continue;
    reports.set(named, [...(reports.get(named) ?? []), m]);
  }
  return { members, reports };
}

export type TeamRow<M> = {
  member: M;
  depth: number;
  /** One entry per level: true where that level still has someone below. */
  trail: boolean[];
};

/** A team as rows under its orchestrator's: the lead first, everyone else under who they report to. */
export function teamRows<M extends Seat>(team: Team<M>, leadId?: string): TeamRow<M>[] {
  const rows: TeamRow<M>[] = [];
  const placed = new Set<string>();
  const place = (members: readonly M[], depth: number, trail: boolean[]) => {
    const mine = members.filter((m) => !placed.has(m.sessionId));
    for (const m of mine) placed.add(m.sessionId);
    mine.forEach((member, i) => {
      const own = [...trail, i < mine.length - 1];
      rows.push({ member, depth, trail: own });
      place(team.reports.get(member.sessionId) ?? [], depth + 1, own);
    });
  };
  const lead = team.members.filter((m) => m.sessionId === leadId);
  const reporting = new Set([...team.reports.values()].flat().map((m) => m.sessionId));
  place([...lead, ...team.members.filter((m) => m.sessionId !== leadId && !reporting.has(m.sessionId))], 1, []);
  // Two who report to each other hang from nobody: they still belong on the list.
  const lost = team.members.filter((m) => !placed.has(m.sessionId));
  if (lost.length > 0) place(lost, 1, []);
  return rows;
}
