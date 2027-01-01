import { openSettings } from "@/store/ui";

let asked: string | null = null;

/** Opens an agent's tool servers in Settings, wherever that was asked for. */
export function openAgentTools(adapterId: string): void {
  asked = adapterId;
  openSettings("agent");
}

/** The agent whose tools were asked for, for the page to open on; `forgetAskedTools` once it has. */
export const askedTools = (): string | null => asked;
export const forgetAskedTools = (): void => {
  asked = null;
};
