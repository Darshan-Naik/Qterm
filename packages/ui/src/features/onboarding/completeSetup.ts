import { CompleteSetup, SaveDefaultAdapterID } from "../../../wailsjs/go/main/App";
import { uiStore } from "@/store/ui";

/** Keeps the agent picked to start with, if one was, and enters the workspace. */
export async function completeSetup(agentId = "") {
  try {
    if (agentId) await SaveDefaultAdapterID(agentId);
    await CompleteSetup();
  } catch {
    // Still leave setup so a save failure cannot trap the user.
  }
  uiStore.set({ appMode: "workspace" });
}
