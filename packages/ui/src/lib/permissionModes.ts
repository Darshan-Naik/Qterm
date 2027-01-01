/**
 * Which permission modes a chat can be in. That depends on its agent (one may
 * have no way to ask first) and on the model (one may not run in auto). Go has
 * the same rules, and holds chats to them (internal/chat/modes.go).
 */

/** In the order they are offered. */
export const MODE_ORDER = ["ask", "accept-edits", "auto", "full-access", "plan"] as const;

export type ModeId = (typeof MODE_ORDER)[number];

/** How much leave each gives, least first. */
const MODE_RANK: Record<ModeId, number> = { plan: 0, ask: 1, "accept-edits": 2, auto: 3, "full-access": 4 };

/** The bit of a model a mode depends on. */
export type ModeModel = { noAuto?: boolean } | null | undefined;

/** The agent's own, whatever the model. One that doesn't say has them all. */
export function agentModes(own: readonly string[] | undefined): ModeId[] {
  return MODE_ORDER.filter((mode) => !own?.length || own.includes(mode));
}

export function modelAllowsMode(mode: ModeId, model: ModeModel): boolean {
  return mode !== "auto" || !model?.noAuto;
}

/**
 * The mode a chat will run in where the wanted one can't be had: the next one
 * down, never up. Only an agent whose least is more than that runs above it.
 */
export function modeInForce(wanted: string | undefined, own: readonly string[] | undefined, model: ModeModel): ModeId {
  const mode = MODE_ORDER.find((m) => m === wanted) ?? "ask";
  const available = agentModes(own).filter((m) => modelAllowsMode(m, model));
  if (available.length === 0 || available.includes(mode)) return mode;
  // Not down to plan, which would stop the work rather than hold it back.
  const byLeave = available.filter((m) => m !== "plan").sort((a, b) => MODE_RANK[a] - MODE_RANK[b]);
  return byLeave.filter((m) => MODE_RANK[m] < MODE_RANK[mode]).pop() ?? byLeave[0] ?? available[0];
}
