import { createContext, useContext } from "react";

export { formatQueuedThreadsBrief } from "./threadQueueBrief";

export type PRThreadQueueContextValue = {
  queuedIds: ReadonlySet<string>;
  canQueue: boolean;
  toggleThread: (threadId: string) => void;
};

const EMPTY_SET: ReadonlySet<string> = new Set();

export const PRThreadQueueContext = createContext<PRThreadQueueContextValue>({
  queuedIds: EMPTY_SET,
  canQueue: false,
  toggleThread: () => undefined,
});

export function usePRThreadQueue(): PRThreadQueueContextValue {
  return useContext(PRThreadQueueContext);
}
