import { createContext, useContext } from "react";

/**
 * The reply whose fenced blocks are drawn as cards (charts, diagrams, shell
 * blocks to run), by its item id. Null where code is only shown.
 */
export const MarkdownCardsContext = createContext<string | null>(null);

export const useMarkdownCards = (): string | null => useContext(MarkdownCardsContext);
